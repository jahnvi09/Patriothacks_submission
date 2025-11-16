/**
 * AI Code Quality Evaluator - Frontend JavaScript
 * 
 * External Dependencies:
 * - Pyodide (MPL 2.0): https://pyodide.org - Browser Python runtime
 * 
 * See CREDITS.md for full attribution.
 */

let pyodideReady = null;
let selectedPythonFiles = [];

const API_BASE_URL = 'http://localhost:5001/api';

async function initPyodideAndAdapter() {
  const pyodide = await loadPyodide({ 
    indexURL: "https://cdn.jsdelivr.net/pyodide/v0.24.0/full/" 
  });
  
  const resp = await fetch("pyodide_adapter.py");
  const pyCode = await resp.text();
  pyodide.runPython(pyCode);
  
  return pyodide;
}

async function analyzeInBrowser(code) {
  if (!pyodideReady) pyodideReady = initPyodideAndAdapter();
  const pyodide = await pyodideReady;
  
  const analyze = pyodide.globals.get("analyze_code_simple");
  const jsonStr = analyze(code);
  const jsStr = jsonStr.toString();
  
  try { 
    analyze.destroy && analyze.destroy(); 
  } catch(e) {}
  
  return JSON.parse(jsStr);
}

async function checkAPIHealth() {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    if (response.ok) {
      const data = await response.json();
      return {
        healthy: data.status === 'healthy',
        guidelinesLoaded: data.guidelines_loaded || false,
        guidelinesWordCount: data.guidelines_word_count || 0
      };
    }
    return { healthy: false };
  } catch (error) {
    console.error('Backend health check failed:', error);
    return { healthy: false };
  }
}

async function generateCodeFromAPI(prompt) {
  const response = await fetch(`${API_BASE_URL}/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt })
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to generate code');
  }
  
  return await response.json();
}

async function evaluateCodeFromAPI(code) {
  const response = await fetch(`${API_BASE_URL}/evaluate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code })
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to evaluate code');
  }
  
  return await response.json();
}

async function improveCodeFromAPI(code, prompt = 'Improve this code', maxIterations = 3) {
  const response = await fetch(`${API_BASE_URL}/improve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ 
      code, 
      prompt,
      max_iterations: maxIterations
    })
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to improve code');
  }
  
  return await response.json();
}

function calculateProductionScore(evalResults) {
  let score = 0;
  const breakdown = {};

  if (!evalResults.syntax_ok) {
    return { 
      total_score: 0, 
      rating: "Not Ready", 
      percentage: 0,
      breakdown: { syntax: 0 } 
    };
  }

  breakdown.syntax = 20;
  score += 20;

  if (evalResults.has_docstrings) {
    breakdown.documentation = 15;
    score += 15;
  } else {
    breakdown.documentation = 0;
  }

  const complexity = evalResults.avg_complexity || 0;
  if (complexity <= 5) {
    breakdown.complexity = 15;
    score += 15;
  } else if (complexity <= 10) {
    breakdown.complexity = 10;
    score += 10;
  } else {
    breakdown.complexity = Math.max(0, 15 - (complexity - 10));
    score += breakdown.complexity;
  }

  const securityIssues = evalResults.security?.security_issues || 0;
  if (securityIssues === 0) {
    breakdown.security = 20;
    score += 20;
  } else {
    breakdown.security = Math.max(0, 20 - (securityIssues * 5));
    score += breakdown.security;
  }

  let errScore = 0;
  const errHandling = evalResults.error_handling || {};
  if (errHandling.has_try_except) errScore += 4;
  if (errHandling.bare_except_count === 0) errScore += 2;
  if (errHandling.has_logging) errScore += 2;
  if (errHandling.has_validation) errScore += 2;
  breakdown.error_handling = errScore;
  score += errScore;

  const tests = evalResults.test_coverage || {};
  if (tests.has_tests && tests.assertion_count > 0) {
    breakdown.tests = 10;
    score += 10;
  } else {
    breakdown.tests = 0;
  }

  const mi = evalResults.maintainability?.maintainability_index || 0;
  if (mi > 85) {
    breakdown.maintainability = 10;
    score += 10;
  } else if (mi > 65) {
    breakdown.maintainability = 7;
    score += 7;
  } else if (mi > 40) {
    breakdown.maintainability = 4;
    score += 4;
  } else {
    breakdown.maintainability = 0;
  }

  let rating;
  if (score >= 85) rating = "Production Ready";
  else if (score >= 70) rating = "Nearly Ready";
  else if (score >= 50) rating = "Needs Work";
  else rating = "Not Ready";

  return {
    total_score: score,
    max_score: 100,
    percentage: Math.round((score / 100) * 100),
    rating: rating,
    breakdown: breakdown
  };
}

function generateRecommendations(evalResults) {
  const recommendations = [];

  if (!evalResults.has_docstrings) {
    recommendations.push("Add docstrings to all functions and classes for better documentation");
  }
  if ((evalResults.avg_complexity || 0) > 10) {
    recommendations.push("Refactor complex functions to reduce cyclomatic complexity (target < 10)");
  }
  if (evalResults.security?.high_severity > 0) {
    recommendations.push("Fix high-severity security vulnerabilities immediately");
  }
  if (!evalResults.error_handling?.has_try_except) {
    recommendations.push("Add proper error handling with try-except blocks");
  }
  if (!evalResults.test_coverage?.has_tests) {
    recommendations.push("Implement unit tests with assertions for better code reliability");
  }
  if ((evalResults.maintainability?.maintainability_index || 100) < 65) {
    recommendations.push("Improve code maintainability by adding comments and reducing complexity");
  }
  if (!evalResults.error_handling?.has_validation) {
    recommendations.push("Add input validation to improve code robustness");
  }
  if ((evalResults.error_handling?.bare_except_count || 0) > 0) {
    recommendations.push("Replace bare except clauses with specific exception types");
  }
  if (!evalResults.error_handling?.has_logging) {
    recommendations.push("Implement logging for better debugging and monitoring");
  }

  return recommendations;
}

function renderProductionScore(prodScore) {
  const scoreValue = document.getElementById('scoreValue');
  const scorePercentage = document.getElementById('scorePercentage');
  const scoreRating = document.getElementById('scoreRating');
  const scoreRing = document.getElementById('scoreRing');

  let currentScore = 0;
  const targetScore = prodScore.total_score;
  const increment = targetScore / 50;
  
  const scoreAnimation = setInterval(() => {
    currentScore += increment;
    if (currentScore >= targetScore) {
      currentScore = targetScore;
      clearInterval(scoreAnimation);
    }
    scoreValue.textContent = Math.round(currentScore);
  }, 20);

  scorePercentage.textContent = `${prodScore.percentage}%`;
  scoreRating.textContent = prodScore.rating;
  
  const circumference = 2 * Math.PI * 54;
  const offset = circumference - (prodScore.percentage / 100) * circumference;
  scoreRing.style.strokeDashoffset = offset;

  const ratingColors = {
    'Production Ready': '#059669',
    'Nearly Ready': '#10b981',
    'Needs Work': '#f59e0b',
    'Not Ready': '#ef4444'
  };
  scoreRing.style.stroke = ratingColors[prodScore.rating] || '#0ea5e9';
}

function renderScoreBreakdown(breakdown) {
  const container = document.getElementById('scoreBreakdown');
  container.innerHTML = '';

  const maxScores = {
    syntax: 20,
    documentation: 15,
    complexity: 15,
    security: 20,
    error_handling: 10,
    tests: 10,
    maintainability: 10
  };

  Object.entries(breakdown).forEach(([category, score]) => {
    const maxScore = maxScores[category] || 10;
    const percentage = (score / maxScore) * 100;
    
    let ratingClass = 'poor';
    if (percentage >= 90) ratingClass = 'excellent';
    else if (percentage >= 70) ratingClass = 'good';
    else if (percentage >= 50) ratingClass = 'moderate';

    const item = document.createElement('div');
    item.className = `breakdown-item ${ratingClass}`;
    item.innerHTML = `
      <div class="breakdown-header">
        <span class="breakdown-label">${category.replace('_', ' ')}</span>
        <span class="breakdown-score">${score}/${maxScore}</span>
      </div>
      <div class="breakdown-bar">
        <div class="breakdown-bar-fill" style="width: ${percentage}%"></div>
      </div>
    `;
    container.appendChild(item);
  });
}

function renderMetricCard(containerId, items) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';

  items.forEach(({ label, value, status }) => {
    const item = document.createElement('div');
    item.className = 'metric-item';
    item.innerHTML = `
      <span class="metric-label">${label}</span>
      <span class="metric-value ${status || ''}">${value}</span>
    `;
    container.appendChild(item);
  });
}

function renderRecommendations(recommendations) {
  const container = document.getElementById('recommendationsList');
  container.innerHTML = '';

  if (recommendations.length === 0) {
    container.innerHTML = `
      <div class="no-recommendations">
        <span>No major recommendations. Code follows best practices.</span>
      </div>
    `;
    return;
  }

  // Add header explaining recommendations
  const header = document.createElement('div');
  header.className = 'recommendations-header';
  header.innerHTML = `
    <p style="margin-bottom: 15px; color: #64748b; font-size: 0.95rem;">
       Based on the test results, here are <strong>${recommendations.length}</strong> recommendation(s) to improve your code. 
      Click <strong>"Improve Code"</strong> below to have our AI automatically apply these improvements.
    </p>
  `;
  container.appendChild(header);

  recommendations.forEach((rec, index) => {
    const item = document.createElement('div');
    item.className = 'recommendation-item';
    
    // Determine priority based on keywords
    let priority = 'medium';
    let priorityIcon = '!!';
    if (rec.toLowerCase().includes('critical') || rec.toLowerCase().includes('security') || rec.toLowerCase().includes('high-severity')) {
      priority = 'high';
      priorityIcon = '!!!';
    } else if (rec.toLowerCase().includes('add') || rec.toLowerCase().includes('implement')) {
      priority = 'low';
      priorityIcon = '!';
    }
    
    item.innerHTML = `
      <div class="recommendation-content">
        <span class="recommendation-priority-icon">${priorityIcon}</span>
        <span class="recommendation-text"><strong>${index + 1}.</strong> ${rec}</span>
      </div>
    `;
    item.dataset.priority = priority;
    container.appendChild(item);
  });
}

function displayResults(evalResults, code) {
  currentLanguage = 'python'; // Track current language
  const prodScore = calculateProductionScore(evalResults);
  const recommendations = generateRecommendations(evalResults);

  document.getElementById('loadingState').classList.add('hidden');
  document.getElementById('resultsSection').classList.remove('hidden');

  renderProductionScore(prodScore);
  renderScoreBreakdown(prodScore.breakdown);

  renderMetricCard('basicMetrics', [
    { label: 'Syntax Valid', value: evalResults.syntax_ok ? 'Yes' : 'No', status: evalResults.syntax_ok ? 'success' : 'danger' },
    { label: 'Functions', value: evalResults.functions || 0 },
    { label: 'Avg Complexity', value: (evalResults.avg_complexity || 0).toFixed(1), status: (evalResults.avg_complexity || 0) <= 5 ? 'success' : (evalResults.avg_complexity || 0) <= 10 ? 'warning' : 'danger' },
    { label: 'Has Docstrings', value: evalResults.has_docstrings ? 'Yes' : 'No', status: evalResults.has_docstrings ? 'success' : 'warning' }
  ]);

  const sec = evalResults.security || {};
  renderMetricCard('securityMetrics', [
    { label: 'Total Issues', value: sec.security_issues || 0, status: (sec.security_issues || 0) === 0 ? 'success' : 'warning' },
    { label: 'High Severity', value: sec.high_severity || 0, status: (sec.high_severity || 0) === 0 ? 'success' : 'danger' },
    { label: 'Status', value: sec.error ? 'Scanner unavailable' : (sec.security_issues || 0) === 0 ? 'Secure' : 'Issues found', status: sec.error ? '' : (sec.security_issues || 0) === 0 ? 'success' : 'warning' }
  ]);

  // Render error handling metrics
  const err = evalResults.error_handling || {};
  renderMetricCard('errorHandlingMetrics', [
    { label: 'Try-Except Blocks', value: err.exception_count || 0, status: (err.exception_count || 0) > 0 ? 'success' : 'warning' },
    { label: 'Bare Except Clauses', value: err.bare_except_count || 0, status: (err.bare_except_count || 0) === 0 ? 'success' : 'danger' },
    { label: 'Has Logging', value: err.has_logging ? 'Yes' : 'No', status: err.has_logging ? 'success' : 'warning' },
    { label: 'Input Validation', value: err.has_validation ? 'Yes' : 'No', status: err.has_validation ? 'success' : 'warning' }
  ]);

  // Render test metrics
  const tests = evalResults.test_coverage || {};
  renderMetricCard('testMetrics', [
    { label: 'Has Tests', value: tests.has_tests ? 'Yes' : 'No', status: tests.has_tests ? 'success' : 'danger' },
    { label: 'Test Functions', value: tests.test_functions || 0, status: (tests.test_functions || 0) > 0 ? 'success' : 'warning' },
    { label: 'Assertions', value: tests.assertion_count || 0, status: (tests.assertion_count || 0) > 0 ? 'success' : 'warning' },
    { label: 'Frameworks', value: tests.test_frameworks?.join(', ') || 'None' }
  ]);

  // Render maintainability metrics
  const mi = evalResults.maintainability || {};
  renderMetricCard('maintainabilityMetrics', [
    { label: 'MI Score', value: (mi.maintainability_index || 0).toFixed(1), status: (mi.maintainability_index || 0) > 85 ? 'success' : (mi.maintainability_index || 0) > 65 ? 'warning' : 'danger' },
    { label: 'Rating', value: mi.rating || 'N/A' },
    { label: 'Halstead Volume', value: (mi.halstead_volume || 0).toFixed(1) },
    { label: 'Logical LOC', value: mi.lloc || 0 }
  ]);

  // Render SOLID metrics
  const solid = evalResults.solid_principles || {};
  renderMetricCard('solidMetrics', [
    { label: 'SRP Score', value: `${(solid.srp_score || 0).toFixed(1)}/100`, status: (solid.srp_score || 0) > 80 ? 'success' : (solid.srp_score || 0) > 60 ? 'warning' : 'danger' },
    { label: 'Classes', value: solid.class_count || 0 },
    { label: 'Avg Methods/Class', value: (solid.avg_methods_per_class || 0).toFixed(1) },
    { label: 'God Classes', value: solid.god_classes?.join(', ') || 'None', status: (solid.god_classes?.length || 0) === 0 ? 'success' : 'warning' }
  ]);

  // Render recommendations
  renderRecommendations(recommendations);

  document.querySelector('#evaluatedCode code').textContent = code;

  document.getElementById('resultsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.addEventListener("DOMContentLoaded", () => {
  const codeInput = document.getElementById('codeInput');
  const promptInput = document.getElementById('promptInput');
  const analyzeBtn = document.getElementById('analyzeBtn');
  const loadExampleBtn = document.getElementById('loadExampleBtn');
  const copyCodeBtn = document.getElementById('copyCodeBtn');
  const toggleBtns = document.querySelectorAll('.toggle-btn');
  const pasteMode = document.getElementById('pasteMode');
  const generateMode = document.getElementById('generateMode');

  // Clear input fields on page load/refresh
  if (codeInput) codeInput.value = '';
  if (promptInput) promptInput.value = '';

  toggleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      
      toggleBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      // Clear results when switching modes
      clearAllResults();
      
      if (mode === 'paste') {
        pasteMode.classList.add('active');
        generateMode.classList.remove('active');
        analyzeBtn.innerHTML = 'Evaluate Code Quality';
        analyzeBtn.classList.remove('btn-warning');
      } else {
        pasteMode.classList.remove('active');
        generateMode.classList.add('active');
        analyzeBtn.innerHTML = ' Generate & Evaluate Code';
        analyzeBtn.classList.add('btn-warning');
        
        checkBackendStatus();
      }
    });
  });

  async function checkBackendStatus() {
    const statusEl = document.getElementById('backendStatus');
    const indicator = statusEl.querySelector('.status-indicator');
    const statusText = statusEl.querySelector('.status-text');
    const notice = document.getElementById('backendNotice');
    
    indicator.className = 'status-indicator checking';
    statusText.textContent = 'Checking backend connection...';
    
    const healthStatus = await checkAPIHealth();
    
    if (healthStatus.healthy) {
      indicator.className = 'status-indicator connected';
      
      // Build status message with guidelines info
      let statusMessage = 'Backend connected and ready';
      if (healthStatus.guidelinesLoaded) {
        statusMessage += ` | Guidelines loaded (${healthStatus.guidelinesWordCount} words)`;
      } else {
        statusMessage += ' | No custom guidelines (using defaults)';
      }
      
      statusText.textContent = statusMessage;
      if (notice) notice.classList.add('collapsed');
    } else {
      indicator.className = 'status-indicator disconnected';
      statusText.textContent = 'Backend not available - setup required';
      if (notice) notice.classList.remove('collapsed');
    }
  }

  const toggleNoticeBtn = document.getElementById('toggleNotice');
  const backendNotice = document.getElementById('backendNotice');
  
  if (toggleNoticeBtn) {
    toggleNoticeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      backendNotice.classList.toggle('collapsed');
      toggleNoticeBtn.textContent = backendNotice.classList.contains('collapsed') 
        ? 'Show Details' 
        : 'Hide Details';
    });
  }

  loadExampleBtn.addEventListener('click', () => {
    codeInput.value = `def calculate_factorial(n):
    """Calculate factorial of a number with error handling."""
    if not isinstance(n, int):
        raise TypeError("Input must be an integer")
    if n < 0:
        raise ValueError("Factorial not defined for negative numbers")
    
    if n == 0 or n == 1:
        return 1
    
    result = 1
    for i in range(2, n + 1):
        result *= i
    return result

class Calculator:
    """Simple calculator with basic operations."""
    
    def add(self, a, b):
        """Add two numbers."""
        return a + b
    
    def subtract(self, a, b):
        """Subtract b from a."""
        return a - b
    
    def multiply(self, a, b):
        """Multiply two numbers."""
        return a * b
    
    def divide(self, a, b):
        """Divide a by b with error handling."""
        try:
            return a / b
        except ZeroDivisionError:
            raise ValueError("Cannot divide by zero")

# Test functions
def test_factorial():
    """Test factorial calculation."""
    assert calculate_factorial(5) == 120
    assert calculate_factorial(0) == 1
    
def test_calculator():
    """Test calculator operations."""
    calc = Calculator()
    assert calc.add(2, 3) == 5
    assert calc.subtract(5, 3) == 2`;

    document.querySelector('[data-mode="paste"]').click();
  });

  // Function to clear all previous results and reset to fresh state
  function clearAllResults() {
    // Hide all result sections
    document.getElementById('resultsSection').classList.add('hidden');
    document.getElementById('multiFileResults').classList.add('hidden');
    document.getElementById('loadingState').classList.add('hidden');
    
    // Remove improved code section if it exists
    const improvedCodeSection = document.getElementById('improvedCodeSection');
    if (improvedCodeSection) {
      improvedCodeSection.remove();
    }
    
    // Reset improvement progress and results
    const improvementProgress = document.getElementById('improvementProgress');
    const improvementResults = document.getElementById('improvementResults');
    if (improvementProgress) improvementProgress.classList.add('hidden');
    if (improvementResults) improvementResults.classList.add('hidden');
    
    // Clear multi-file results
    const filesReportList = document.getElementById('filesReportList');
    if (filesReportList) filesReportList.innerHTML = '';
    
    // Reset counters
    document.getElementById('filesAnalyzedCount').textContent = '0';
    document.getElementById('avgScore').textContent = '0';
    document.getElementById('filesNeedFix').textContent = '0';
    document.getElementById('filesReady').textContent = '0';
    
    // Clear evaluated code display
    const evaluatedCode = document.querySelector('#evaluatedCode code');
    if (evaluatedCode) evaluatedCode.textContent = '';
    
    // Reset score display
    document.getElementById('scoreValue').textContent = '0';
    document.getElementById('scoreRating').textContent = 'Not Evaluated';
    document.getElementById('scorePercentage').textContent = '0%';
    
    // Clear recommendations
    const recommendationsList = document.getElementById('recommendationsList');
    if (recommendationsList) recommendationsList.innerHTML = '';
    
    // Clear breakdowns
    const scoreBreakdown = document.getElementById('scoreBreakdown');
    if (scoreBreakdown) scoreBreakdown.innerHTML = '';
    
    // Clear all metric cards
    ['basicMetrics', 'securityMetrics', 'errorHandlingMetrics', 'testMetrics', 'maintainabilityMetrics', 'solidMetrics'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });
  }

  analyzeBtn.addEventListener('click', async () => {
    // Clear all previous results before starting new analysis
    clearAllResults();
    
    const activeMode = document.querySelector('.toggle-btn.active').dataset.mode;

    if (activeMode === 'paste') {
      // Check which tab is active (paste or upload)
      const activeTab = document.querySelector('.code-tab.active').dataset.tab;
      
      if (activeTab === 'upload') {
        // Multi-file upload mode
        await analyzeMultipleFiles();
      } else {
        // Single code paste mode
        const code = codeInput.value.trim();
        
        if (!code) {
          alert('Please paste some Python code to evaluate.');
          return;
        }

        const apiHealthy = await checkAPIHealth();
        
        document.getElementById('resultsSection').classList.add('hidden');
        document.getElementById('multiFileResults').classList.add('hidden');
        const loadingState = document.getElementById('loadingState');
        loadingState.classList.remove('hidden');

        try {
          let evalResults;
          
          if (apiHealthy.healthy) {
            loadingState.querySelector('.loading-text').textContent = 'Analyzing Python code quality and production readiness...';
            loadingState.querySelector('.loading-subtext').textContent = 'Evaluating syntax, security, maintainability, and best practices';
            
            const response = await evaluateCodeFromAPI(code);
            evalResults = response.evaluation;
          } else {
            loadingState.querySelector('.loading-text').textContent = 'Analyzing code in browser...';
            loadingState.querySelector('.loading-subtext').textContent = 'Limited analysis (API offline). Start API server for full evaluation.';
            
            evalResults = await analyzeInBrowser(code);
          }
          
          displayResults(evalResults, code);
        } catch (err) {
          document.getElementById('loadingState').classList.add('hidden');
          alert(`Analysis failed: ${err.message}`);
          console.error(err);
        }
      }
    } else {
      const prompt = promptInput.value.trim();
      
      if (!prompt) {
        alert('Please describe what you want to build.');
        return;
      }

      const apiHealthy = await checkAPIHealth();
      if (!apiHealthy) {
        if (confirm(' Backend API Not Available\n\nThe code generation backend is not running.\n\nWould you like to see setup instructions?\n\nClick OK to see instructions, or Cancel to continue.')) {
          alert(' Setup Instructions:\n\n1. Install dependencies:\n  \n2. Set API key:\n   export OPENAI_API_KEY="your_key"\n\n3. Start the API server:\n   python api.py\n\n4. The server will run on http://localhost:5001\n\nThen try generating code again!');
        }
        return;
      }

      document.getElementById('resultsSection').classList.add('hidden');
      const loadingState = document.getElementById('loadingState');
      loadingState.classList.remove('hidden');
      loadingState.querySelector('.loading-text').textContent = 'Generating Python code with AI...';
      loadingState.querySelector('.loading-subtext').textContent = 'This may take 10-20 seconds. OpenAI is creating production-ready code for you.';

      try {
        const response = await generateCodeFromAPI(prompt);
        
        if (response.success) {
          const evalResults = response.evaluation;
          const code = response.code;
          
          loadingState.querySelector('.loading-text').textContent = 'Analyzing code quality and production readiness...';
          loadingState.querySelector('.loading-subtext').textContent = 'Evaluating syntax, security, maintainability, and best practices';
          
          displayResults(evalResults, code);
        } else {
          throw new Error(response.error || 'Code generation failed');
        }
      } catch (err) {
        document.getElementById('loadingState').classList.add('hidden');
        loadingState.querySelector('.loading-text').textContent = 'Analyzing code quality and production readiness...';
        loadingState.querySelector('.loading-subtext').textContent = 'Evaluating syntax, security, maintainability, and best practices';
        
        alert(`Code generation failed: ${err.message}\n\nMake sure the API server is running:\npython api.py`);
        console.error(err);
      }
    }
  });

  copyCodeBtn.addEventListener('click', () => {
    const code = document.querySelector('#evaluatedCode code').textContent;
    navigator.clipboard.writeText(code).then(() => {
      const originalText = copyCodeBtn.innerHTML;
      copyCodeBtn.innerHTML = '<span>✓ Copied!</span>';
      setTimeout(() => {
        copyCodeBtn.innerHTML = originalText;
      }, 2000);
    });
  });

  const improveCodeBtn = document.getElementById('improveCodeBtn');
  improveCodeBtn.addEventListener('click', async () => {
    const code = document.querySelector('#evaluatedCode code').textContent;
    if (!code || code.trim() === '') {
      alert('No code to improve. Please evaluate code first.');
      return;
    }

    const apiHealthy = await checkAPIHealth();
    if (!apiHealthy) {
      alert('Backend API is required for code improvement.\n\nPlease ensure the API server is running:\npython3 api.py');
      return;
    }

    const improvementProgress = document.getElementById('improvementProgress');
    const improvementResults = document.getElementById('improvementResults');
    
    // Update progress message to explain what's happening
    const progressText = improvementProgress.querySelector('.progress-text');
    const progressDetails = improvementProgress.querySelector('.progress-details');
    
    progressText.textContent = 'Analyzing recommendations and applying improvements...';
    progressDetails.innerHTML = '<span style="color: #64748b;">Our AI is automatically fixing the issues identified in the evaluation</span>';
    
    improvementProgress.classList.remove('hidden');
    improvementResults.classList.add('hidden');
    improveCodeBtn.disabled = true;

    try {
      const response = await improveCodeFromAPI(code, 'Improve this code for production readiness', 3);
      
      if (response.success) {
        improvementProgress.classList.add('hidden');
        improvementResults.classList.remove('hidden');
        
        const originalScore = response.original_score.total_score;
        const finalScore = response.final_score.total_score;
        const gain = finalScore - originalScore;
        
        document.getElementById('originalScoreValue').textContent = originalScore;
        document.getElementById('improvedScoreValue').textContent = finalScore;
        document.getElementById('scoreGainValue').textContent = gain >= 0 ? `+${gain}` : gain;
        
        // Show iterations and fulfillment stats
        const iterationsInfo = document.getElementById('iterationsPerformed');
        const fulfilledCount = response.fulfillment_stats?.fulfilled_count || 0;
        const totalCount = response.fulfillment_stats?.total_count || 0;
        const fulfillmentRate = response.fulfillment_stats?.fulfillment_rate || 0;
        
        iterationsInfo.innerHTML = `
          ${response.iterations} iteration${response.iterations !== 1 ? 's' : ''} performed<br>
          <span style="font-size: 0.9rem; color: #64748b;">
            Fulfilled ${fulfilledCount}/${totalCount} recommendations (${fulfillmentRate.toFixed(0)}%)
          </span>
        `;
        
        // Update the main evaluation results to show the improved code's metrics
        displayResults(response.final_evaluation, response.improved_code);
        
        // Update the production score with improved score
        renderProductionScore(response.final_score);
        
        // Display fulfilled and remaining recommendations
        const recContainer = document.getElementById('recommendationsList');
        
        if (response.recommendations_fulfilled && response.recommendations_fulfilled.length > 0) {
          // Show fulfilled recommendations
          let fulfilledHTML = `
            <div style="background: #ecfdf5; border: 1px solid #86efac; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
              <h4 style="color: #065f46; margin: 0 0 12px 0; font-size: 1rem;">
                ✓ Recommendations Fulfilled (${response.recommendations_fulfilled.length})
              </h4>
              <ul style="margin: 0; padding-left: 20px; color: #065f46;">
          `;
          response.recommendations_fulfilled.forEach(rec => {
            fulfilledHTML += `<li style="margin: 4px 0; font-size: 0.9rem;"><s>${rec}</s></li>`;
          });
          fulfilledHTML += `</ul></div>`;
          recContainer.innerHTML = fulfilledHTML;
        }
        
        // Update recommendations with remaining recommendations for the improved code
        if (response.recommendations && response.recommendations.length > 0) {
          const remainingHTML = `
            <div style="margin-top: 16px;">
              <h4 style="color: #dc2626; margin: 0 0 12px 0; font-size: 1rem;">
                Remaining Recommendations (${response.recommendations.length})
              </h4>
            </div>
          `;
          if (response.recommendations_fulfilled && response.recommendations_fulfilled.length > 0) {
            recContainer.innerHTML += remainingHTML;
          }
          renderRecommendations(response.recommendations);
        } else if (!response.recommendations_fulfilled || response.recommendations_fulfilled.length === 0) {
          // Show success message if no recommendations at all
          recContainer.innerHTML = `
            <div class="no-recommendations" style="background: #ecfdf5; border: 1px solid #86efac; color: #065f46;">
              <span>Excellent! All recommendations have been applied. Your code is production-ready!</span>
            </div>
          `;
        } else {
          // All recommendations fulfilled
          recContainer.innerHTML += `
            <div class="no-recommendations" style="background: #ecfdf5; border: 1px solid #86efac; color: #065f46; margin-top: 16px;">
              <span>Excellent! All remaining recommendations have been applied. Your code is production-ready!</span>
            </div>
          `;
        }
        
        // Always show the improved code section
        const evaluatedCodePre = document.getElementById('evaluatedCode');
        let improvedCodeSection = document.getElementById('improvedCodeSection');
        
        if (!improvedCodeSection) {
          improvedCodeSection = document.createElement('div');
          improvedCodeSection.id = 'improvedCodeSection';
          improvedCodeSection.style.marginTop = '24px';
          improvedCodeSection.style.padding = '20px';
          improvedCodeSection.style.background = 'linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)';
          improvedCodeSection.style.borderRadius = '12px';
          improvedCodeSection.style.border = '2px solid #86efac';
          improvedCodeSection.innerHTML = `
            <div class="code-display-header" style="margin-bottom: 16px;">
              <h3 style="color: #065f46; display: flex; align-items: center; gap: 8px;">
                <span>Improved Code - Score: ${finalScore}/100 (+${gain} points)</span>
              </h3>
              <button id="copyImprovedCodeBtn" class="btn-secondary" title="Copy improved code" style="background: white;">
                <span>Copy Improved Code</span>
              </button>
            </div>
            <div style="padding: 12px; background: white; border: 1px solid #86efac; border-radius: 8px; margin-bottom: 12px;">
              <p style="margin: 0; font-size: 0.95rem; color: #065f46; line-height: 1.6;">
                <strong>Auto-Improvements Applied:</strong> The AI has automatically fixed ${response.iterations} iteration${response.iterations !== 1 ? 's' : ''} worth of issues 
                based on the evaluation metrics and recommendations. All identified problems have been addressed.
              </p>
            </div>
            <pre id="improvedCode" class="code-display" style="background: #1e1e1e; color: #d4d4d4; border: 1px solid #d1d5db;"><code style="color: #d4d4d4;"></code></pre>
          `;
          evaluatedCodePre.parentNode.insertBefore(improvedCodeSection, evaluatedCodePre.nextSibling);
          
          // Add copy button handler for improved code
          document.getElementById('copyImprovedCodeBtn').addEventListener('click', () => {
            const improvedCode = document.querySelector('#improvedCode code').textContent;
            navigator.clipboard.writeText(improvedCode).then(() => {
              const btn = document.getElementById('copyImprovedCodeBtn');
              const originalText = btn.innerHTML;
              btn.innerHTML = '<span>Copied!</span>';
              setTimeout(() => {
                btn.innerHTML = originalText;
              }, 2000);
            });
          });
        } else {
          // Update the header with new score
          const header = improvedCodeSection.querySelector('h3 span:last-child');
          if (header) {
            header.textContent = `Improved Code - Score: ${finalScore}/100 (+${gain} points)`;
          }
          const infoBox = improvedCodeSection.querySelector('div[style*="padding: 12px"] p');
          if (infoBox) {
            infoBox.innerHTML = `<strong>Auto-Improvements Applied:</strong> The AI has automatically fixed ${response.iterations} iteration${response.iterations !== 1 ? 's' : ''} worth of issues 
            based on the evaluation metrics and recommendations. All identified problems have been addressed.`;
          }
        }
        
        // Set the improved code
        document.querySelector('#improvedCode code').textContent = response.improved_code;
        
        // Scroll to the improved code section
        setTimeout(() => {
          improvedCodeSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 500);
        
        // Show success message
        if (gain > 0) {
          setTimeout(() => {
            alert(`Code Improved Successfully!\n\n` +
                  `Score improved from ${originalScore} to ${finalScore} (+${gain} points)\n\n` +
                  `The AI has automatically applied the recommendations from your evaluation.`);
          }, 1000);
        }
      } else {
        throw new Error(response.error || 'Improvement failed');
      }
    } catch (err) {
      improvementProgress.classList.add('hidden');
      alert(`Code improvement failed: ${err.message}\n\nMake sure the API server is running with a valid OpenAI API key.`);
      console.error(err);
    } finally {
      improveCodeBtn.disabled = false;
      // Reset progress text
      progressText.textContent = 'Applying iterative improvements...';
      progressDetails.innerHTML = '<span id="improvementIteration">Iteration 1/3</span><span id="improvementScore">Score: 0 → 0</span>';
    }
  });

  // Multi-file analysis function
  async function analyzeMultipleFiles() {
    if (selectedPythonFiles.length === 0) {
      alert('Please select at least one Python file to analyze.');
      return;
    }

    const apiHealthy = await checkAPIHealth();
    if (!apiHealthy.healthy) {
      alert('Backend API is required for multi-file analysis.\n\nPlease ensure the API server is running:\npython api.py');
      return;
    }

    document.getElementById('resultsSection').classList.add('hidden');
    document.getElementById('multiFileResults').classList.add('hidden');
    const loadingState = document.getElementById('loadingState');
    loadingState.classList.remove('hidden');
    loadingState.querySelector('.loading-text').textContent = `Analyzing ${selectedPythonFiles.length} file(s)...`;
    loadingState.querySelector('.loading-subtext').textContent = 'Evaluating each file for quality and production readiness';

    try {
      const results = [];
      
      for (let i = 0; i < selectedPythonFiles.length; i++) {
        const file = selectedPythonFiles[i];
        const code = await file.text();
        
        loadingState.querySelector('.loading-text').textContent = `Analyzing ${file.name} (${i + 1}/${selectedPythonFiles.length})...`;
        
        const response = await evaluateCodeFromAPI(code);
        const prodScore = calculateProductionScore(response.evaluation);
        
        results.push({
          filename: file.name,
          code: code,
          evaluation: response.evaluation,
          score: prodScore,
          recommendations: generateRecommendations(response.evaluation)
        });
      }
      
      displayMultiFileResults(results);
    } catch (err) {
      document.getElementById('loadingState').classList.add('hidden');
      alert(`Multi-file analysis failed: ${err.message}`);
      console.error(err);
    }
  }

  function displayMultiFileResults(results) {
    document.getElementById('loadingState').classList.add('hidden');
    document.getElementById('resultsSection').classList.add('hidden');
    const multiFileResults = document.getElementById('multiFileResults');
    multiFileResults.classList.remove('hidden');

    // Update counts
    document.getElementById('filesAnalyzedCount').textContent = results.length;
    
    const avgScore = Math.round(results.reduce((sum, r) => sum + r.score.total_score, 0) / results.length);
    const needsFix = results.filter(r => r.score.total_score < 70).length;
    const ready = results.filter(r => r.score.total_score >= 85).length;
    
    document.getElementById('avgScore').textContent = avgScore;
    document.getElementById('filesNeedFix').textContent = needsFix;
    document.getElementById('filesReady').textContent = ready;

    // Render file report cards
    const filesReportList = document.getElementById('filesReportList');
    filesReportList.innerHTML = results.map((result, index) => {
      const scoreClass = result.score.total_score >= 85 ? 'good' : 
                         result.score.total_score >= 70 ? 'medium' : 'poor';
      const cardClass = result.score.total_score >= 85 ? 'production-ready' : 
                        result.score.total_score >= 50 ? 'needs-fix' : 'critical';
      
      // Check if this file has been improved
      const improvedBadge = result.improved ? 
        `<span class="improved-badge" style="background: #10b981; color: white; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem; margin-left: 8px;">
          ✨ Improved (+${result.improvement})
        </span>` : '';
      
      // Show improved code preview if available
      const codePreview = result.improved ? 
        `<div class="improved-code-preview" style="margin-top: 12px; padding: 12px; background: #f0fdf4; border: 1px solid #86efac; border-radius: 8px;">
          <div style="font-size: 0.85rem; color: #065f46; margin-bottom: 8px;">
            <strong>Auto-Improved Code:</strong> Score ${result.originalScore} → ${result.score.total_score}
          </div>
          <pre style="background: white; padding: 8px; border-radius: 4px; overflow-x: auto; max-height: 200px; font-size: 0.8rem; margin: 0;"><code>${escapeHtml(result.code.substring(0, 500))}${result.code.length > 500 ? '\n...' : ''}</code></pre>
        </div>` : '';
      
      return `
        <div class="file-report-card ${cardClass}" data-file-index="${index}">
          <div class="file-report-header">
            <h3 class="file-report-name">${result.filename}${improvedBadge}</h3>
            <div class="file-report-score ${scoreClass}">${result.score.total_score}/100</div>
          </div>
          <div class="file-report-summary">
            <div class="file-report-stat">
              <strong>Rating:</strong> ${result.score.rating}
            </div>
            <div class="file-report-stat">
              <strong>Issues:</strong> ${result.recommendations.length}
            </div>
            <div class="file-report-stat">
              <strong>Security:</strong> ${result.evaluation.security?.security_issues || 0} issues
            </div>
          </div>
          ${codePreview}
          <div class="file-report-actions">
            <button class="btn-view-details" data-index="${index}">View ${result.improved ? 'Improved' : 'Details'}</button>
            <button class="btn-improve-file" data-index="${index}" ${result.improved ? 'style="display:none;"' : ''}>Improve This File</button>
          </div>
        </div>
      `;
    }).join('');

    // Helper function to escape HTML
    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    // Add click handlers for view details
    document.querySelectorAll('.btn-view-details').forEach(btn => {
      btn.addEventListener('click', () => {
        const index = parseInt(btn.dataset.index);
        const result = results[index];
        
        // Toggle details section for this file
        const card = btn.closest('.file-report-card');
        let detailsSection = card.querySelector('.file-details-section');
        
        if (detailsSection) {
          // Details already exist - toggle visibility
          const isHidden = detailsSection.classList.contains('hidden');
          detailsSection.classList.toggle('hidden');
          btn.textContent = isHidden ? 'Hide Details' : `View ${result.improved ? 'Improved' : 'Details'}`;
        } else {
          // Create details section
          detailsSection = document.createElement('div');
          detailsSection.className = 'file-details-section';
          detailsSection.style.cssText = 'margin-top: 16px; padding: 16px; background: #f8fafc; border-radius: 8px; border-top: 2px solid #e2e8f0;';
          
          // Create detailed breakdown
          const breakdown = result.score.breakdown || {};
          const breakdownHTML = Object.entries(breakdown).map(([key, value]) => 
            `<div class="breakdown-item" style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
              <span style="text-transform: capitalize;">${key.replace(/_/g, ' ')}</span>
              <span style="font-weight: 600;">${value}</span>
            </div>`
          ).join('');
          
          const recommendationsHTML = result.recommendations.length > 0 ? 
            `<div style="margin-top: 16px;">
              <h4 style="margin: 0 0 8px 0; color: #dc2626;">Recommendations (${result.recommendations.length})</h4>
              <ul style="margin: 0; padding-left: 20px;">
                ${result.recommendations.map(rec => `<li style="margin: 4px 0; font-size: 0.9rem;">${rec}</li>`).join('')}
              </ul>
            </div>` : 
            `<div style="margin-top: 16px; padding: 12px; background: #ecfdf5; border: 1px solid #86efac; border-radius: 6px; color: #065f46;">
              ✓ No recommendations - Code is production ready!
            </div>`;
          
          // Code sections - show original and improved if file was improved
          let codeHTML = '';
          if (result.improved && result.originalCode) {
            // Show both original and improved code
            codeHTML = `
              <div style="margin-top: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <h4 style="margin: 0;">Original Code (Score: ${result.originalScore})</h4>
                  <button class="copy-original-btn" data-index="${index}" style="padding: 6px 12px; background: #64748b; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 0.85rem;">
                    Copy Original
                  </button>
                </div>
                <pre style="background: #1e1e1e; color: #d4d4d4; padding: 12px; border-radius: 6px; overflow-x: auto; max-height: 300px; font-size: 0.85rem; margin: 0;"><code class="original-code-${index}">${escapeHtml(result.originalCode)}</code></pre>
              </div>
              <div style="margin-top: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <h4 style="margin: 0; color: #10b981;">Improved Code (Score: ${result.score.total_score}) <span style="font-size: 0.9rem; color: #059669;">+${result.improvement} points</span></h4>
                  <button class="copy-improved-btn" data-index="${index}" style="padding: 6px 12px; background: #10b981; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 0.85rem;">
                    Copy Improved
                  </button>
                </div>
                <pre style="background: #1e1e1e; color: #d4d4d4; padding: 12px; border-radius: 6px; overflow-x: auto; max-height: 300px; font-size: 0.85rem; margin: 0;"><code class="improved-code-${index}">${escapeHtml(result.code)}</code></pre>
              </div>
            `;
          } else {
            // Show just the code
            codeHTML = `
              <div style="margin-top: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <h4 style="margin: 0;">Code Preview</h4>
                  <button class="copy-code-btn" data-index="${index}" style="padding: 6px 12px; background: #3b82f6; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 0.85rem;">
                    Copy Code
                  </button>
                </div>
                <pre style="background: #1e1e1e; color: #d4d4d4; padding: 12px; border-radius: 6px; overflow-x: auto; max-height: 400px; font-size: 0.85rem; margin: 0;"><code class="code-${index}">${escapeHtml(result.code)}</code></pre>
              </div>
            `;
          }
          
          detailsSection.innerHTML = `
            <h4 style="margin: 0 0 12px 0;">Quality Metrics Breakdown</h4>
            <div class="breakdown-grid" style="background: white; padding: 12px; border-radius: 6px;">
              ${breakdownHTML}
            </div>
            ${recommendationsHTML}
            ${codeHTML}
          `;
          
          // Insert before actions
          const actions = card.querySelector('.file-report-actions');
          actions.parentNode.insertBefore(detailsSection, actions);
          
          // Add copy button event listeners
          const copyOriginalBtn = detailsSection.querySelector('.copy-original-btn');
          const copyImprovedBtn = detailsSection.querySelector('.copy-improved-btn');
          const copyCodeBtn = detailsSection.querySelector('.copy-code-btn');
          
          if (copyOriginalBtn) {
            copyOriginalBtn.addEventListener('click', () => {
              navigator.clipboard.writeText(result.originalCode).then(() => {
                const originalText = copyOriginalBtn.textContent;
                copyOriginalBtn.textContent = 'Copied!';
                setTimeout(() => copyOriginalBtn.textContent = originalText, 2000);
              });
            });
          }
          
          if (copyImprovedBtn) {
            copyImprovedBtn.addEventListener('click', () => {
              navigator.clipboard.writeText(result.code).then(() => {
                const originalText = copyImprovedBtn.textContent;
                copyImprovedBtn.textContent = 'Copied!';
                setTimeout(() => copyImprovedBtn.textContent = originalText, 2000);
              });
            });
          }
          
          if (copyCodeBtn) {
            copyCodeBtn.addEventListener('click', () => {
              navigator.clipboard.writeText(result.code).then(() => {
                const originalText = copyCodeBtn.textContent;
                copyCodeBtn.textContent = 'Copied!';
                setTimeout(() => copyCodeBtn.textContent = originalText, 2000);
              });
            });
          }
          
          btn.textContent = 'Hide Details';
          
          // Scroll to the card
          setTimeout(() => {
            card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }, 100);
        }
      });
    });

    // Add click handlers for improve file
    document.querySelectorAll('.btn-improve-file').forEach(btn => {
      btn.addEventListener('click', async () => {
        const index = parseInt(btn.dataset.index);
        const result = results[index];
        
        btn.disabled = true;
        btn.textContent = 'Improving...';
        
        try {
          const response = await improveCodeFromAPI(result.code, `Improve ${result.filename} for production readiness`, 3);
          
          if (response.success) {
            // Store the original code before updating
            results[index].originalCode = result.code;
            results[index].originalScore = result.score?.total_score || 0;
            
            // Update the result with improved code
            results[index].code = response.improved_code;
            results[index].evaluation = response.final_evaluation;
            results[index].score = response.final_score;
            results[index].recommendations = response.recommendations || [];
            results[index].improved = true;
            results[index].improvement = response.final_score.total_score - (result.score?.total_score || 0);
            
            // Show success notification
            const improvement = response.final_score.total_score - (result.score?.total_score || 0);
            alert(`${result.filename} improved successfully!\n\n` +
                  `Score: ${result.score?.total_score || 0} → ${response.final_score.total_score} (+${improvement} points)\n\n` +
                  `The improved code is now displayed. Click "View Details" to see the full analysis.`);
            
            // Re-render the results to show improved badge
            displayMultiFileResults(results);
            
            // Scroll to the updated file card
            setTimeout(() => {
              const cards = document.querySelectorAll('.file-report-card');
              if (cards[index]) {
                cards[index].scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
            }, 300);
          } else {
            throw new Error(response.error || 'Improvement failed');
          }
        } catch (err) {
          alert(`Failed to improve ${result.filename}: ${err.message}`);
          btn.disabled = false;
          btn.textContent = 'Improve This File';
        }
      });
    });

    multiFileResults.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Guidelines Upload Event Handlers
  const selectGuidelinesBtn = document.getElementById('selectGuidelinesBtn');
  const guidelinesFileInput = document.getElementById('guidelinesFileInput');
  const guidelinesFileInfo = document.getElementById('guidelinesFileInfo');
  const uploadGuidelinesBtn = document.getElementById('uploadGuidelinesBtn');
  const cancelGuidelinesBtn = document.getElementById('cancelGuidelinesBtn');

  if (selectGuidelinesBtn) {
    selectGuidelinesBtn.addEventListener('click', () => {
      guidelinesFileInput.click();
    });
  }

  if (guidelinesFileInput) {
    guidelinesFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        document.getElementById('guidelinesFileName').textContent = file.name;
        const fileSizeKB = (file.size / 1024).toFixed(2);
        document.getElementById('guidelinesFileSize').textContent = fileSizeKB + ' KB';
        guidelinesFileInfo.style.display = 'block';
      }
    });
  }

  if (cancelGuidelinesBtn) {
    cancelGuidelinesBtn.addEventListener('click', () => {
      guidelinesFileInput.value = '';
      guidelinesFileInfo.style.display = 'none';
      document.getElementById('guidelinesUploadStatus').style.display = 'none';
    });
  }

  if (uploadGuidelinesBtn) {
    uploadGuidelinesBtn.addEventListener('click', async () => {
      const file = guidelinesFileInput.files[0];
      if (!file) {
        alert('Please select a file first');
        return;
      }

      const formData = new FormData();
      formData.append('file', file);

      const statusDiv = document.getElementById('guidelinesUploadStatus');
      statusDiv.innerHTML = '<p>Uploading...</p>';
      statusDiv.className = 'upload-status';
      statusDiv.style.display = 'block';

      try {
        const response = await fetch('http://localhost:5001/api/guidelines/upload', {
          method: 'POST',
          body: formData
        });

        const data = await response.json();

        if (data.success) {
          statusDiv.className = 'upload-status success';
          statusDiv.innerHTML = `<p><strong>Upload Successful!</strong></p><p>${data.message}</p>`;
          guidelinesFileInfo.style.display = 'none';
          guidelinesFileInput.value = '';
          
          // Refresh backend status
          await checkBackendStatus();
        } else {
          throw new Error(data.error || 'Upload failed');
        }
      } catch (err) {
        statusDiv.className = 'upload-status error';
        statusDiv.innerHTML = `<p><strong>Upload Failed</strong></p><p>${err.message}</p>`;
      }
    });
  }

  // Python Files Upload Event Handlers
  const selectPythonFilesBtn = document.getElementById('selectPythonFilesBtn');
  const pythonFilesInput = document.getElementById('pythonFilesInput');
  const selectedFilesList = document.getElementById('selectedFilesList');

  if (selectPythonFilesBtn) {
    selectPythonFilesBtn.addEventListener('click', () => {
      pythonFilesInput.click();
    });
  }

  if (pythonFilesInput) {
    pythonFilesInput.addEventListener('change', (e) => {
      selectedPythonFiles = Array.from(e.target.files);
      renderSelectedFiles();
    });
  }

  function renderSelectedFiles() {
    if (selectedPythonFiles.length === 0) {
      selectedFilesList.innerHTML = '';
      return;
    }

    selectedFilesList.innerHTML = selectedPythonFiles.map((file, index) => `
      <div class="file-item">
        <span class="file-item-name">${file.name}</span>
        <span class="file-item-size">${(file.size / 1024).toFixed(2)} KB</span>
        <button class="btn-remove-file" data-index="${index}">×</button>
      </div>
    `).join('');

    // Add remove handlers
    document.querySelectorAll('.btn-remove-file').forEach(btn => {
      btn.addEventListener('click', () => {
        const index = parseInt(btn.dataset.index);
        selectedPythonFiles.splice(index, 1);
        renderSelectedFiles();
      });
    });
  }

  // Code Tab Switching
  const codeTabs = document.querySelectorAll('.code-tab');
  codeTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const tabName = tab.dataset.tab;
      
      // Clear results when switching tabs
      clearAllResults();
      
      // Update tab buttons
      codeTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      
      // Update tab content
      document.querySelectorAll('.code-tab-content').forEach(content => {
        content.classList.remove('active');
      });
      
      if (tabName === 'paste') {
        document.getElementById('pasteCodeTab').classList.add('active');
      } else if (tabName === 'upload') {
        document.getElementById('uploadFilesTab').classList.add('active');
      }
    });
  });
});

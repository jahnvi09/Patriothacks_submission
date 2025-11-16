# Codecker

In today's rapidly evolving AI landscape, developers increasingly rely on AI tools like GitHub Copilot and ChatGPT to generate code. However, a critical question emerged: How do we ensure AI-generated code meets production-ready standards while adhering to company-specific guidelines?

I was inspired by observing the disconnect between "code that works" and "code that's ready for real-world deployment." Many AI-generated solutions lack proper error handling, security measures, comprehensive testing, and, most critically, fail to follow the specific coding standards that organizations require. Whether it's NASA's rules for safety-critical systems, Google's style guides, or custom enterprise standards, companies have invested decades in developing guidelines that ensure code quality, maintainability, and safety.

The real-world problem: Every company has unique coding standards, but AI models trained on general internet data cannot inherently follow these proprietary guidelines. A developer at NASA needs different code than a startup building a social media app, yet generic LLMs produce generic code.
This project was born from recognizing that production-ready code must align with organizational standards. I envisioned a system where:

- Companies can upload their own coding guidelines (MISRA C, custom security policies, etc.)

- AI-generated code is automatically evaluated against these specific standards

- The system iteratively refines code to meet company requirements, not just generic best practices

- Every line of generated code is traceable to compliance with uploaded guidelines


Step 1: Create Virtual Environment
python3 -m venv .venv
source .venv/bin/activate  


Step 2: Install Dependencies**

pip install -r requirements.txt


Step 3: Set API Key

export OPENAI_API_KEY="your_open_api_key_here" in .env file

Step 4: Start the Application
python3 api.py & python3 -m http.server 8080


Alternatively:

If the website doesn't load, you can just do:python3 hackathon.py  as well



# Credits and Attributions

## External APIs and Services

### OpenAi API
- **Purpose**: Large Language Model for code generation
- **URL**: https://platform.openai.com/api-keys
- **License**: Commercial API service
- **Usage**: Code generation via llama-3.3-70b-versatile model

### Pyodide
- **Purpose**: Python runtime for WebAssembly
- **URL**: https://pyodide.org
- **License**: Mozilla Public License 2.0
- **Usage**: Browser-based Python code execution and analysis
- **CDN**: https://cdn.jsdelivr.net/pyodide/v0.24.0/full/

## Python Libraries

### Flask
- **Purpose**: Web framework for REST API
- **URL**: https://flask.palletsprojects.com
- **License**: BSD-3-Clause
- **Version**: 3.0.0+

### Flask-CORS
- **Purpose**: Cross-Origin Resource Sharing support
- **URL**: https://flask-cors.readthedocs.io
- **License**: MIT
- **Version**: 4.0.0+

### Groq Python SDK
- **Purpose**: Python client for Groq API
- **URL**: https://github.com/groq/groq-python
- **License**: Apache 2.0
- **Version**: 0.9.0+

### Radon
- **Purpose**: Code metrics and complexity analysis
- **URL**: https://radon.readthedocs.io
- **License**: MIT
- **Version**: 6.0.1+
- **Usage**: Cyclomatic complexity, Halstead metrics, maintainability index

### Bandit
- **Purpose**: Security vulnerability scanning for Python
- **URL**: https://bandit.readthedocs.io
- **License**: Apache 2.0
- **Version**: 1.7.5+
- **Usage**: Static security analysis

## Fonts

### Inter
- **Source**: Google Fonts
- **URL**: https://fonts.google.com/specimen/Inter
- **License**: SIL Open Font License 1.1
- **Designer**: Rasmus Andersson

### JetBrains Mono
- **Source**: Google Fonts
- **URL**: https://fonts.google.com/specimen/JetBrains+Mono
- **License**: SIL Open Font License 1.1
- **Designer**: JetBrains

## Development Tools and References

### Python AST Module
- **Purpose**: Abstract Syntax Tree parsing
- **Documentation**: https://docs.python.org/3/library/ast.html
- **License**: Python Software Foundation License
- **Usage**: Code structure analysis

### MDN Web Docs
- **Purpose**: Reference for HTML/CSS/JavaScript
- **URL**: https://developer.mozilla.org
- **License**: CC0 1.0 Universal

## Methodologies and Concepts

### SOLID Principles
- **Reference**: Object-oriented design principles
- **Original Author**: Robert C. Martin
- **Usage**: Code quality assessment for Single Responsibility Principle

### Cyclomatic Complexity
- **Reference**: Software metric for code complexity
- **Original Author**: Thomas J. McCabe (1976)
- **Usage**: Code complexity scoring

### Maintainability Index
- **Reference**: Software maintainability metric
- **Original Paper**: Oman & Hagemeister (1992)
- **Usage**: Code maintainability scoring

### Halstead Complexity Measures
- **Reference**: Software science metrics
- **Original Author**: Maurice Howard Halstead (1977)
- **Usage**: Code volume and complexity analysis

## Original Work

All custom implementations, algorithms, and user interface designs in this project are original work created by the development team. The scoring algorithms, iterative refinement system, and evaluation methodology are custom implementations not derived from any external sources.

## License Compliance

This project uses various open-source libraries and follows their respective licenses. All dependencies are listed in `requirements.txt` and used in accordance with their license terms.

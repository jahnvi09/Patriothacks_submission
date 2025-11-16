"""
Flask API for AI Code Quality Evaluator
Provides endpoints for code generation and evaluation

External Dependencies:
- Flask (BSD-3-Clause): https://flask.palletsprojects.com
- Flask-CORS (MIT): https://flask-cors.readthedocs.io
- See CREDITS.md for full attribution
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import os
import tempfile
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()
from hackathon import (
    generate_code,
    evaluate_code,
    calculate_production_score,
    generate_recommendations,
    refine_code_automatic
)

app = Flask(__name__)
CORS(app)

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
if OPENAI_API_KEY:
    os.environ["OPENAI_API_KEY"] = OPENAI_API_KEY


@app.route('/api/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    # Get guidelines status
    from hackathon import CODING_GUIDELINES
    guidelines_loaded = bool(CODING_GUIDELINES and len(CODING_GUIDELINES) > 0)
    guidelines_word_count = len(CODING_GUIDELINES.split()) if CODING_GUIDELINES else 0
    
    return jsonify({
        "status": "healthy",
        "message": "AI Code Quality Evaluator API is running",
        "api_key_set": bool(OPENAI_API_KEY),
        "guidelines_loaded": guidelines_loaded,
        "guidelines_word_count": guidelines_word_count
    })


@app.route('/api/generate', methods=['POST'])
def generate_code_endpoint():
    """
    Generate code from a prompt
    
    Request body:
    {
        "prompt": "Create a REST API for user authentication"
    }
    
    Response:
    {
        "code": "generated Python code",
        "evaluation": { ... },
        "production_score": { ... },
        "recommendations": [ ... ]
    }
    """
    try:
        data = request.get_json()
        
        if not data or 'prompt' not in data:
            return jsonify({"error": "Missing 'prompt' in request body"}), 400
        
        prompt = data['prompt'].strip()
        
        if not prompt:
            return jsonify({"error": "Prompt cannot be empty"}), 400
        
        # Generate code
        print(f"Generating code for prompt: {prompt[:100]}...")
        generated_code = generate_code(prompt)
        
        # Evaluate the generated code
        print("Evaluating generated code...")
        eval_results = evaluate_code(generated_code)
        
        # Calculate production score
        prod_score = calculate_production_score(eval_results)
        
        # Generate recommendations
        recommendations = generate_recommendations(eval_results)
        
        return jsonify({
            "success": True,
            "code": generated_code,
            "evaluation": eval_results,
            "production_score": prod_score,
            "recommendations": recommendations
        })
        
    except Exception as e:
        print(f"Error in generate endpoint: {e}")
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


@app.route('/api/evaluate', methods=['POST'])
def evaluate_code_endpoint():
    """
    Evaluate existing Python code
    
    Request body:
    {
        "code": "Python code to evaluate"
    }
    
    Response:
    {
        "evaluation": { ... },
        "production_score": { ... },
        "recommendations": [ ... ]
    }
    """
    try:
        data = request.get_json()
        
        if not data or 'code' not in data:
            return jsonify({"error": "Missing 'code' in request body"}), 400
        
        code = data['code'].strip()
        
        if not code:
            return jsonify({"error": "Code cannot be empty"}), 400
        
        # Evaluate the Python code
        print("Evaluating Python code...")
        eval_results = evaluate_code(code)
        prod_score = calculate_production_score(eval_results)
        recommendations = generate_recommendations(eval_results)
        
        return jsonify({
            "success": True,
            "evaluation": eval_results,
            "production_score": prod_score,
            "recommendations": recommendations
        })
        
    except Exception as e:
        print(f"Error in evaluate endpoint: {e}")
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


@app.route('/api/improve', methods=['POST'])
def improve_code_endpoint():
    """
    Apply iterative improvements to Python code based on test results and recommendations
    
    Request body:
    {
        "prompt": "Original task description",
        "code": "Python code to improve",
        "max_iterations": 8  // optional, default 8
    }
    
    Response:
    {
        "success": true,
        "original_code": "...",
        "improved_code": "...",
        "original_score": {...},
        "final_score": {...},
        "iterations": 3,
        "improvement_history": [...],
        "recommendations_applied": [...],
        "recommendations": [...]
    }
    """
    try:
        data = request.get_json()
        
        if not data or 'code' not in data:
            return jsonify({"error": "Missing 'code' in request body"}), 400
        
        code = data['code'].strip()
        prompt = data.get('prompt', 'Improve this code').strip()
        max_iterations = data.get('max_iterations', 8)
        
        if not code:
            return jsonify({"error": "Code cannot be empty"}), 400
        
        print(f"\n{'='*60}")
        print(f"IMPROVEMENT REQUEST")
        print(f"{'='*60}")
        print(f"Improving Python code (max {max_iterations} iterations)...")
        
        # Evaluate original code and get recommendations
        original_eval = evaluate_code(code)
        original_score = calculate_production_score(original_eval)
        original_recommendations = generate_recommendations(original_eval)
        
        print(f"\nOriginal Score: {original_score['total_score']}/100")
        print(f"Original Recommendations: {len(original_recommendations)}")
        for i, rec in enumerate(original_recommendations[:5], 1):
            print(f"  {i}. {rec[:80]}...")
        
        # Apply improvements based on recommendations
        print(f"\n🤖 Starting AI-powered improvements based on recommendations...")
        improved_code, final_eval, iterations, history = refine_code_automatic(
            prompt, code, original_eval
        )
        
        final_score = calculate_production_score(final_eval)
        final_recommendations = generate_recommendations(final_eval)
        
        # Compare recommendations to see which were fulfilled
        from hackathon import compare_recommendations
        rec_comparison = compare_recommendations(original_recommendations, final_recommendations)
        
        print(f"\n{'='*60}")
        print(f"IMPROVEMENT COMPLETE")
        print(f"{'='*60}")
        print(f"Final Score: {final_score['total_score']}/100")
        print(f"Improvement: +{final_score['total_score'] - original_score['total_score']} points")
        print(f"Iterations: {iterations}")
        print(f"Recommendations Fulfilled: {rec_comparison['fulfilled_count']}/{rec_comparison['total_count']} ({rec_comparison['fulfillment_rate']:.1f}%)")
        print(f"Remaining Recommendations: {len(final_recommendations)}")
        print(f"{'='*60}\n")
        
        return jsonify({
            "success": True,
            "original_code": code,
            "improved_code": improved_code,
            "original_score": original_score,
            "original_evaluation": original_eval,
            "final_score": final_score,
            "final_evaluation": final_eval,
            "iterations": iterations,
            "improvement_history": history,
            "original_recommendations": original_recommendations,  # All initial recommendations
            "recommendations_fulfilled": rec_comparison['fulfilled'],  # Recommendations that were addressed
            "recommendations": final_recommendations,  # Remaining recommendations still needed
            "fulfillment_stats": {
                "fulfilled_count": rec_comparison['fulfilled_count'],
                "total_count": rec_comparison['total_count'],
                "fulfillment_rate": rec_comparison['fulfillment_rate']
            }
        })
        
    except Exception as e:
        print(f"Error in improve endpoint: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


@app.route('/api/guidelines/upload', methods=['POST'])
def upload_guidelines():
    """
    Upload and convert guidelines file to text format
    Supports: PDF, DOCX, TXT, MD
    """
    try:
        if 'file' not in request.files:
            return jsonify({"success": False, "error": "No file provided"}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({"success": False, "error": "No file selected"}), 400
        
        # Get file extension
        filename = file.filename.lower()
        file_ext = os.path.splitext(filename)[1]
        
        # Save uploaded file temporarily
        temp_dir = tempfile.gettempdir()
        temp_path = os.path.join(temp_dir, filename)
        file.save(temp_path)
        
        # Extract text based on file type
        extracted_text = ""
        
        try:
            if file_ext == '.txt' or file_ext == '.md':
                # Plain text files
                with open(temp_path, 'r', encoding='utf-8', errors='ignore') as f:
                    extracted_text = f.read()
            
            elif file_ext == '.pdf':
                # PDF files
                try:
                    import PyPDF2
                    with open(temp_path, 'rb') as f:
                        pdf_reader = PyPDF2.PdfReader(f)
                        for page in pdf_reader.pages:
                            extracted_text += page.extract_text() + "\n"
                except Exception as pdf_err:
                    # Fallback to pdfplumber
                    try:
                        import pdfplumber
                        with pdfplumber.open(temp_path) as pdf:
                            for page in pdf.pages:
                                text = page.extract_text()
                                if text:
                                    extracted_text += text + "\n"
                    except Exception:
                        raise Exception(f"Failed to extract PDF: {pdf_err}")
            
            elif file_ext in ['.docx', '.doc']:
                # Word documents
                try:
                    from docx import Document
                    doc = Document(temp_path)
                    for para in doc.paragraphs:
                        extracted_text += para.text + "\n"
                except Exception as docx_err:
                    raise Exception(f"Failed to extract DOCX: {docx_err}")
            
            else:
                return jsonify({
                    "success": False,
                    "error": f"Unsupported file type: {file_ext}. Supported: .txt, .md, .pdf, .docx"
                }), 400
            
            # Clean up extracted text
            extracted_text = extracted_text.strip()
            
            if not extracted_text:
                return jsonify({
                    "success": False,
                    "error": "No text could be extracted from the file"
                }), 400
            
            # Save to guidelines.txt
            guidelines_path = Path(__file__).parent / "guidelines.txt"
            with open(guidelines_path, 'w', encoding='utf-8') as f:
                f.write(extracted_text)
            
            # Reload guidelines in hackathon module
            import importlib
            import hackathon
            importlib.reload(hackathon)
            
            word_count = len(extracted_text.split())
            
            print(f"\n{'='*60}")
            print(f"GUIDELINES UPLOADED")
            print(f"{'='*60}")
            print(f"File: {filename}")
            print(f"Type: {file_ext}")
            print(f"Words: {word_count}")
            print(f"Saved to: guidelines.txt")
            print(f"{'='*60}\n")
            
            return jsonify({
                "success": True,
                "message": f"Guidelines uploaded successfully! Extracted {word_count} words from {filename}",
                "filename": filename,
                "word_count": word_count,
                "file_type": file_ext
            })
            
        finally:
            # Clean up temp file
            if os.path.exists(temp_path):
                os.remove(temp_path)
                
    except Exception as e:
        print(f"Error uploading guidelines: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


if __name__ == '__main__':
    # Delete guidelines.txt on server startup
    guidelines_path = Path(__file__).parent / "guidelines.txt"
    if guidelines_path.exists():
        try:
            guidelines_path.unlink()
            print("🗑️  Deleted existing guidelines.txt")
        except Exception as e:
            print(f"⚠️  Could not delete guidelines.txt: {e}")
    
    print("="*60)
    print("AI Code Quality Evaluator API")
    print("="*60)
    print(f"API Key set: {bool(OPENAI_API_KEY)}")
    print("\nEndpoints:")
    print("  GET  /api/health    - Health check")
    print("  POST /api/generate  - Generate code from prompt")
    print("  POST /api/evaluate  - Evaluate existing code")
    print("  POST /api/improve   - Apply iterative improvements")
    print("  POST /api/guidelines/upload - Upload coding guidelines")
    print("\nStarting server on http://localhost:5001")
    print("="*60)
    print()
    
    # Load guidelines status (should be empty after deletion)
    from hackathon import CODING_GUIDELINES, load_guidelines
    load_guidelines()
    if CODING_GUIDELINES:
        word_count = len(CODING_GUIDELINES.split())
        print(f"✓ Successfully loaded {word_count} words from guidelines.txt")
    else:
        print("ℹ️  No custom guidelines loaded (using defaults)")
    
    print()
    app.run(debug=True, port=5001)
    print("  POST /api/improve   - Apply iterative improvements")
    print("\nStarting server on http://localhost:5001")
    print("Access from browser at: http://localhost:5001")
    print("="*60)
    
    app.run(host='0.0.0.0', port=5001, debug=True, use_reloader=False)

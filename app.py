# here we're importing some libraries like flask request and jsonify, send from directory
from flask import Flask, request, jsonify, send_from_directory

#here we're importing a library that helps us to talk to Googles Ai models
from google import genai

# OS library help us to work with system files and folders 
import os


app = Flask(__name__)
#this is the location of th folder which our files are in.
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

#here we're assigning the gemini client object to the client veriable. So that we can talk to Gemini using like generate_content keywords.
# here client gets our api key and connection settings and so on. 
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
PRIMARY_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
FALLBACK_MODEL = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-2.5-flash-lite")
MODEL_CANDIDATES = [PRIMARY_MODEL, FALLBACK_MODEL]



#here we're creating a function that handels errors and make them understandble to the developers
def extract_error_text(error):
    return str(error or "").strip()


def classify_gemini_error(error):
    error_text = extract_error_text(error)
    lowered = error_text.lower()

    if "429" in lowered or "resource_exhausted" in lowered or "quota" in lowered:
        return 429, "The AI quota is exceeded. Please switch key/project or try later."

    if "503" in lowered or "unavailable" in lowered or "overloaded" in lowered or "high demand" in lowered:
        return 503, "The AI service is busy right now. Please try again in a moment."

    if "404" in lowered or "not_found" in lowered or "not found" in lowered or "not supported for generatecontent" in lowered:
        return 503, "The selected AI model is unavailable in this configuration."

    return 500, "The AI service could not process the request right now."

# here we're creating a function to ask a user text from AI.
def generate_reply(user_text):
    prompt = (
        "You are a helpful voice assistant. "
        "Reply briefly and naturally.\n"
        f"User: {user_text}"
    )

    last_error = None
    
    
    #so here we are checking models, like we have two models and to know which one is working we should check.
    for model_name in MODEL_CANDIDATES:
        if not model_name:
            continue
# and if the model works we can move on to the next step and there we send a request and get response
# so first, above we created prompt for the AI model and now we're sending this prompt to the model
# we do sending request with (client.models.generate_content) key_word, so in our client object we have sub object named models and in this object we have function named generate conten.
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt
            )
            # and here we're extracting the text like content of the real response that comes from GEMINI
            reply_text = (response.text or "").strip()
            if reply_text:
                return reply_text
            raise RuntimeError(f"Empty response returned from model {model_name}.")

        except Exception as error:
            last_error = error
            print(f"GEMINI ERROR [{model_name}]: {error}")
            lowered = extract_error_text(error).lower()
            is_model_lookup_issue = (
                "404" in lowered
                or "not_found" in lowered
                or "not found" in lowered
                or "not supported for generatecontent" in lowered
            )
            
# so here we're checking the error so the checking is like is the problem about model not found or smth and is this model the first one, 
# if two of them are true then try another model if one of them are wrong then ries the same error.
            if is_model_lookup_issue and model_name != MODEL_CANDIDATES[-1]:
                continue

            raise
        
#and this part is almost never run, because to run this we should have last error but to get this we should go inside of 
# exept but there we have raise so it raises the error before and stops function immediately.
    if last_error is not None:
        raise last_error

    raise RuntimeError("No Gemini model is configured.")

#we're creating a route like endpoint here and its url is '/' and whent it recieves GET method it send index.html page to the browser from that directory (BASE_DIR)
@app.route("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")

# this route's work is sending files like style.css, logic.js and so on to the browser when it asks so first browser sends a GET request for the file and flask captures it
# and after that asigns it to the filename veriable so the syntax is "<path:filename>" it means take all the thing that comes after "/" as filename
@app.route("/<path:filename>")
def static_files(filename):
    return send_from_directory(BASE_DIR, filename)

#so here we're talking with frontend so js send us a user text as json and flask trys to read it with request.get_json(silent=True) 
# and silent=True means if json is invalid then be silent do not rasj and return None
@app.route("/ask-ai", methods=["POST"])
def ask_ai():
    data = request.get_json(silent=True) or {}
    #after getting the json data we should get user message now for that we try data.get("message", "")
    user_text = data.get("message", "").strip()

    if not user_text:
        return jsonify({"reply": "I didn't receive any message."}), 400

    try:
        reply_text = generate_reply(user_text)
        return jsonify({"reply": reply_text})

    except Exception as error:
        status_code, friendly_reply = classify_gemini_error(error)
        print("GEMINI FINAL ERROR:", error)
        return jsonify({"reply": friendly_reply}), status_code

if __name__ == "__main__":
    app.run(debug=True)



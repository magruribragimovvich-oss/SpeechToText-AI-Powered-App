# Voice AI Assistant

A browser-based voice AI assistant built with **Python Flask, JavaScript, and the Gemini API**.

The application allows users to speak naturally, converts their speech into text in real time, sends the message to Gemini for processing, and reads the AI response back using browser-based speech synthesis.

## Features

- Real-time speech recognition using the browser Web Speech API
- Interim and final speech transcript display
- Conversational AI powered by Gemini 2.5 Flash
- Gemini 2.5 Flash Lite fallback model
- Browser-based text-to-speech responses
- Real-time microphone waveform visualization
- Reactive audio visualizer using the Web Audio API
- Flask backend with a JSON API endpoint
- Environment-variable based API configuration
- Error handling for AI quota, availability, and model errors
- Responsive custom interface

## How It Works

```
User speaks
    ↓
Browser Speech Recognition
    ↓
JavaScript captures the transcript
    ↓
POST /ask-ai
    ↓
Flask backend
    ↓
Gemini API
    ↓
AI response
    ↓
Flask returns JSON
    ↓
JavaScript displays the response
    ↓
Browser Speech Synthesis reads it aloud
```
The application also uses the Web Audio API to analyze microphone activity and drive the visual waveform while the user is speaking.

## Tech Stack
- Frontend
- HTML
- CSS
- JavaScript
- Web Speech API
- Web Audio API
- Canvas API
- Speech Synthesis API
- Backend
- Python
- Flask
- AI
- Google Gemini API
- Gemini 2.5 Flash
- Gemini 2.5 Flash Lite
- AI Model Fallback

The backend supports a primary and fallback Gemini model.

By default:
```
Primary:  gemini-2.5-flash
Fallback: gemini-2.5-flash-lite
```
The models can also be configured through environment variables.

## Error Handling

The backend handles several common Gemini API failures, including:

- Quota exhaustion
- Service overload or temporary unavailability
- Unsupported or unavailable models
- Empty AI responses
- General API failures

User-friendly error messages are returned to the frontend when the AI service cannot process a request.

## Project Structure
```
voice-ai-assistant/
├── app.py
├── index.html
├── logic.js
├── waveform.js
├── style.css
└── .gitignore
```
## Setup
1. Clone the repository
git clone https://github.com/magruribragimov/voice-ai-assistant.git
cd voice-ai-assistant
2. Install dependencies

Create and activate a virtual environment if desired:
```
python -m venv .venv
```
Windows:
```
.venv\Scripts\activate
```
Then install the required packages:
```
pip install flask google-genai
```
3. Configure the Gemini API key

Create an API key through Google AI Studio and set it as an environment variable.

Windows PowerShell:
```
$env:GEMINI_API_KEY="your_api_key_here"
```
Optional model configuration:
```
$env:GEMINI_MODEL="gemini-2.5-flash"
$env:GEMINI_FALLBACK_MODEL="gemini-2.5-flash-lite"
```
4. Run the application
```
python app.py
```
Then open:
```
http://127.0.0.1:5000
```
## Browser Requirements

Speech recognition depends on browser support for the Web Speech API.

The application is designed to work with browsers that support:

SpeechRecognition / webkitSpeechRecognition
SpeechSynthesis
getUserMedia
Web Audio API

Microphone access must also be permitted by the browser.
API Endpoint
```
POST /ask-ai
```
Request:
```
{
  "message": "Hello, how are you?"
}
```
Response:
```
{
  "reply": "I'm doing well. How can I help you?"
}
```
## What I Learned

This project gave me practical experience with:

Building a Flask backend
Connecting a web application to the Gemini API
Working with browser speech recognition
Handling asynchronous frontend requests
Building JSON-based API communication
Working with browser audio APIs
Creating a reactive Canvas-based visualizer
Handling API errors and model fallbacks
Managing API credentials through environment variables
Future Improvements

Possible improvements include:

Conversation history and context
Persistent conversations
More configurable AI behavior
Additional voice and language support
Improved mobile browser compatibility
Authentication and user accounts
Streaming AI responses
Deployment as a production application
License

This project is available for learning and experimentation.



### One important thing


I've deliberately **not claimed that the speech recognition itself uses Gemini or OpenAI**. Your code shows that the browser's `SpeechRecognition` API handles the speech input, while Gemini handles the AI response. That's the technically accurate description. :contentReference[oaicite:2]{index=2}


And the waveform section is also grounded in your actual implementation: microphone audio is obtained with `getUserMedia`, analyzed through `AudioContext`/`AnalyserNode`, and rendered onto a canvas. 
```
:contentReference[oaicite:3]{index=3} :contentReference[oaicite:4]{index=4}
```

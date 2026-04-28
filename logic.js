(function () {
    const micBtn = document.getElementById("micBtn");
    const output = document.getElementById("output");
    const status = document.getElementById("status");
    const sharedSpeechState = (window.speechAppState = window.speechAppState || {
        isListening: false,
        isSpeaking: false
    });

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    let recognition = null;
    let finalTranscript = "";
    let isStoppingManually = false;

    console.debug("[speech] logic.js loaded");

    function setListening(nextValue) {
        sharedSpeechState.isListening = nextValue;
        window.dispatchEvent(
            new CustomEvent("speech-state-change", {
                detail: {
                    isListening: nextValue,
                    isSpeaking: sharedSpeechState.isSpeaking
                }
            })
        );
    }

    function setSpeaking(nextValue) {
        sharedSpeechState.isSpeaking = nextValue;
        window.dispatchEvent(
            new CustomEvent("speech-state-change", {
                detail: {
                    isListening: sharedSpeechState.isListening,
                    isSpeaking: nextValue
                }
            })
        );
    }

    function setStatus(message) {
        status.textContent = message;
    }

    function resetTranscriptOutput() {
        output.textContent = "";
    }

    function showThinkingState() {
        output.textContent = "Thinking...";
    }

    function speakText(text) {
        window.speechSynthesis.cancel();

        const speech = new SpeechSynthesisUtterance(text);
        speech.lang = "en-US";
        speech.rate = 1;
        speech.pitch = 1;

        window.speechSynthesis.speak(speech);
    }

    async function askAI(message) {
        try {
            const response = await fetch("/ask-ai", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ message })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.reply || "Something went wrong.");
            }

            return data.reply;
        } catch (error) {
            console.error("AI request error:", error);
            return "Sorry, I could not get a response from the AI.";
        }
    }

    async function startListening() {
        if (!recognition || sharedSpeechState.isListening) {
            return;
        }

        finalTranscript = "";
        isStoppingManually = false;
        resetTranscriptOutput();

        try {
            console.debug("[speech] start requested");
            setSpeaking(false);
            recognition.start();
            setStatus("Starting microphone...");
        } catch (error) {
            console.error("Speech recognition start error:", error);
            setListening(false);
            setSpeaking(false);
            setStatus("Unable to start microphone.");
        }
    }

    function stopListening() {
        if (!recognition || !sharedSpeechState.isListening) {
            return;
        }

        isStoppingManually = true;
        setListening(false);
        setSpeaking(false);
        recognition.stop();
        setStatus("Processing...");
    }

    function handleMicClick() {
        console.debug("[speech] mic button clicked", {
            recognitionReady: Boolean(recognition),
            isListening: sharedSpeechState.isListening
        });

        if (!recognition) {
            return;
        }

        if (sharedSpeechState.isListening) {
            stopListening();
        } else {
            startListening();
        }
    }

    function setupRecognition() {
        if (!SpeechRecognition) {
            console.error("[speech] SpeechRecognition API unavailable", {
                userAgent: navigator.userAgent,
                protocol: window.location.protocol,
                isSecureContext: window.isSecureContext
            });
            setStatus("Speech recognition is unavailable here. Open this app in Chrome at http://127.0.0.1:5000.");
            micBtn.disabled = true;
            return;
        }

        console.debug("[speech] SpeechRecognition API detected", {
            constructorName: SpeechRecognition.name || "anonymous"
        });

        recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = "en-US";

        recognition.onstart = () => {
            console.debug("[speech] recognition started");
            setListening(true);
            setSpeaking(false);
            setStatus("Listening...");
        };

        recognition.onspeechstart = () => {
            console.debug("[speech] speech started");
            setSpeaking(true);
        };

        recognition.onspeechend = () => {
            console.debug("[speech] speech ended");
            setSpeaking(false);
        };

        recognition.onresult = (event) => {
            let interimTranscript = "";

            for (let index = event.resultIndex; index < event.results.length; index += 1) {
                const transcript = event.results[index][0].transcript;

                if (event.results[index].isFinal) {
                    finalTranscript += `${transcript} `;
                } else {
                    interimTranscript += transcript;
                }
            }

            output.textContent = `${finalTranscript}${interimTranscript}`;
        };

        recognition.onerror = (event) => {
            console.error("Speech recognition error:", event.error);
            setListening(false);
            setSpeaking(false);
            setStatus(`Error: ${event.error}`);
        };

        recognition.onend = async () => {
            console.debug("[speech] recognition ended", {
                isStoppingManually,
                isListening: sharedSpeechState.isListening
            });

            if (isStoppingManually) {
                const userMessage = finalTranscript.trim();

                if (userMessage) {
                    setStatus("Thinking...");
                    showThinkingState();

                    const aiReply = await askAI(userMessage);
                    output.textContent = aiReply;
                    setStatus("Done");
                    speakText(aiReply);
                } else {
                    setStatus("No speech detected.");
                }

                isStoppingManually = false;
                setSpeaking(false);
                return;
            }

            if (sharedSpeechState.isListening) {
                try {
                    recognition.start();
                } catch (error) {
                    console.error("Speech recognition restart error:", error);
                    setListening(false);
                    setSpeaking(false);
                    setStatus("Microphone stopped unexpectedly.");
                }
                return;
            }

            setSpeaking(false);
            setStatus("Stopped");
        };
    }

    micBtn.addEventListener("click", handleMicClick);
    setupRecognition();
    setListening(false);
})();

(function () {
    const waveformCanvas = document.getElementById("waveformCanvas");
    const micBtn = document.getElementById("micBtn");
    const sharedSpeechState = (window.speechAppState = window.speechAppState || {
        isListening: false,
        isSpeaking: false
    });

    if (!waveformCanvas || !micBtn) {
        throw new Error("Waveform UI elements are missing.");
    }

    const waveformContext = waveformCanvas.getContext("2d");

    let animationFrameId = null;
    let audioContext = null;
    let analyser = null;
    let microphoneStream = null;
    let sourceNode = null;
    let timeDomainData = null;
    let visualizerReady = false;
    let smoothedLevel = 0;
    let visualPhase = 0;
    let currentVisualState = "idle";
    let speakingHoldUntil = 0;
    let displayWaveform = [];
    let easedAmplitude = 0;
    let audioActivity = 0;

    function isListening() {
        return Boolean(sharedSpeechState.isListening);
    }

    function isSpeaking() {
        return Boolean(sharedSpeechState.isSpeaking);
    }

    async function ensureVisualizerAudio() {
        if (visualizerReady || !navigator.mediaDevices?.getUserMedia) {
            return;
        }

        try {
            microphoneStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
            });

            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) {
                return;
            }

            audioContext = new AudioContextClass();
            analyser = audioContext.createAnalyser();
            analyser.fftSize = 1024;
            analyser.smoothingTimeConstant = 0.82;
            timeDomainData = new Uint8Array(analyser.fftSize);
            sourceNode = audioContext.createMediaStreamSource(microphoneStream);
            sourceNode.connect(analyser);
            visualizerReady = true;
        } catch (error) {
            console.error("[waveform] visualizer microphone access failed", error);
        }
    }

    async function startVisualizerAudio() {
        await ensureVisualizerAudio();

        if (audioContext?.state === "suspended") {
            try {
                await audioContext.resume();
            } catch (error) {
                console.error("[waveform] audio context resume failed", error);
            }
        }
    }

    function stopVisualizerAudio() {
        if (audioContext?.state === "running") {
            audioContext.suspend().catch(() => {});
        }
    }

    function resizeWaveform() {
        const ratio = window.devicePixelRatio || 1;
        const rect = waveformCanvas.getBoundingClientRect();
        const width = Math.max(1, Math.floor(rect.width * ratio));
        const height = Math.max(1, Math.floor(rect.height * ratio));

        if (waveformCanvas.width !== width || waveformCanvas.height !== height) {
            waveformCanvas.width = width;
            waveformCanvas.height = height;
        }
    }

    function drawWaveLine(options) {
        const {
            width,
            centerY,
            samples,
            amplitudeScale,
            lineWidth,
            alpha,
            blur,
            glow,
            color,
            horizontalInset
        } = options;

        waveformContext.save();
        waveformContext.lineWidth = lineWidth;
        waveformContext.strokeStyle = color;
        waveformContext.globalAlpha = alpha;
        waveformContext.shadowBlur = blur;
        waveformContext.shadowColor = glow;
        waveformContext.lineCap = "round";
        waveformContext.lineJoin = "round";
        waveformContext.beginPath();

        const steps = samples.length - 1;
        const drawableWidth = width - horizontalInset * 2;
        const points = [];

        for (let index = 0; index <= steps; index += 1) {
            const progress = steps === 0 ? 0 : index / steps;
            const x = horizontalInset + progress * drawableWidth;
            const taper = Math.pow(Math.sin(progress * Math.PI), 1.15);
            const y = centerY + samples[index] * amplitudeScale * taper;
            points.push({ x, y });
        }

        if (points.length > 0) {
            waveformContext.moveTo(points[0].x, points[0].y);

            for (let index = 1; index < points.length - 1; index += 1) {
                const current = points[index];
                const next = points[index + 1];
                const controlX = (current.x + next.x) * 0.5;
                const controlY = (current.y + next.y) * 0.5;
                waveformContext.quadraticCurveTo(current.x, current.y, controlX, controlY);
            }

            const penultimatePoint = points[points.length - 2];
            const lastPoint = points[points.length - 1];
            if (penultimatePoint && lastPoint) {
                waveformContext.quadraticCurveTo(
                    penultimatePoint.x,
                    penultimatePoint.y,
                    lastPoint.x,
                    lastPoint.y
                );
            }
        }

        waveformContext.stroke();
        waveformContext.restore();
    }

    function drawReactiveBars(options) {
        const {
            width,
            height,
            samples,
            brightness,
            horizontalInset
        } = options;

        const barCount = Math.min(34, samples.length);
        const drawableWidth = width - horizontalInset * 2;
        const baseline = height * 0.52;

        waveformContext.save();
        waveformContext.globalCompositeOperation = "screen";

        for (let index = 0; index < barCount; index += 1) {
            const progress = barCount === 1 ? 0 : index / (barCount - 1);
            const sampleIndex = Math.floor(progress * (samples.length - 1));
            const magnitude = Math.abs(samples[sampleIndex]);
            const centerBias = 0.35 + Math.pow(Math.sin(progress * Math.PI), 1.8) * 0.9;
            const barHeight = 12 + magnitude * 82 * centerBias;
            const x = horizontalInset + progress * drawableWidth;
            const widthPx = 2;
            const alpha = (0.08 + magnitude * 0.22) * brightness;

            waveformContext.fillStyle = `rgba(71, 130, 255, ${alpha})`;
            waveformContext.shadowBlur = 12;
            waveformContext.shadowColor = "rgba(92, 156, 255, 0.45)";
            waveformContext.fillRect(x - widthPx / 2, baseline - barHeight / 2, widthPx, barHeight);

            waveformContext.fillStyle = `rgba(202, 230, 255, ${alpha * 0.7})`;
            waveformContext.fillRect(x - 0.5, baseline - barHeight / 2 - 5, 1, 3);
        }

        waveformContext.restore();
    }

    function getWaveState() {
        const now = performance.now();
        const responsiveLevel = Math.pow(Math.min(smoothedLevel / 0.16, 1), 0.82);

        if (!isListening()) {
            currentVisualState = "idle";
            return { amplitude: 0.5, brightness: 0.16, speed: 0.08 };
        }

        if (responsiveLevel > 0.06) {
            speakingHoldUntil = now + 140;
        }

        if (now < speakingHoldUntil) {
            currentVisualState = "speaking";
            return {
                amplitude: 4.5 + responsiveLevel * 24,
                brightness: 0.92,
                speed: 0.18 + responsiveLevel * 0.18
            };
        }

        currentVisualState = "listening";
        return {
            amplitude: 0.75 + responsiveLevel * 4.2,
            brightness: 0.26 + responsiveLevel * 0.2,
            speed: 0.1 + responsiveLevel * 0.08
        };
    }

    function sampleAudioLevel() {
        if (!isListening() || !analyser || !timeDomainData) {
            smoothedLevel += (0 - smoothedLevel) * 0.08;
            audioActivity += (0 - audioActivity) * 0.12;
            return;
        }

        analyser.getByteTimeDomainData(timeDomainData);

        let sumSquares = 0;
        for (let index = 0; index < timeDomainData.length; index += 1) {
            const normalized = (timeDomainData[index] - 128) / 128;
            sumSquares += normalized * normalized;
        }

        const rms = Math.sqrt(sumSquares / timeDomainData.length);
        const noiseFloor = 0.02;
        const gatedRms = Math.max(0, rms - noiseFloor);
        const boostedLevel = Math.pow(Math.min(gatedRms * 7.5, 1), 0.75);

        audioActivity += (boostedLevel - audioActivity) * 0.2;
        smoothedLevel += (audioActivity - smoothedLevel) * (boostedLevel > smoothedLevel ? 0.18 : 0.08);
    }

    function createIdleSamples(sampleCount) {
        const samples = new Array(sampleCount);

        for (let index = 0; index < sampleCount; index += 1) {
            const progress = index / (sampleCount - 1);
            const composedWave =
                Math.sin(progress * 10.5 + visualPhase * 0.18) * 0.045 +
                Math.sin(progress * 20.5 - visualPhase * 0.1) * 0.015;
            samples[index] = composedWave;
        }

        return samples;
    }

    function createLiveSamples(sampleCount) {
        const samples = new Array(sampleCount);

        for (let index = 0; index < sampleCount; index += 1) {
            const progress = index / Math.max(1, sampleCount - 1);
            const centerBias = 0.18 + Math.pow(Math.sin(progress * Math.PI), 1.45) * 0.96;
            const frameWeight = 0.82 + Math.pow(Math.sin(progress * Math.PI), 1.15) * 0.22;
            const baseWave =
                Math.sin(progress * 10.4 + visualPhase * 0.34) * 0.14 +
                Math.sin(progress * 18.4 - visualPhase * 0.14) * 0.05;
            const carrier =
                Math.sin(progress * 12.2 + visualPhase * 0.42) * 0.16 +
                Math.sin(progress * 20.2 + visualPhase * 0.26) * 0.06;
            const accent =
                Math.sin(progress * 28 + visualPhase * 0.8) * 0.012 +
                Math.cos(progress * 17 - visualPhase * 0.54) * 0.01;
            const envelope = smoothedLevel;
            const shapedAverage = Math.sin(progress * 7 + visualPhase * 0.56) * (0.003 + smoothedLevel * 0.08);

            const shapedEnvelope = Math.pow(Math.min(envelope, 1), 0.84) * 0.34;
            const speechLift = shapedEnvelope > 0.03 ? 0.03 + shapedEnvelope * 0.18 : 0;
            samples[index] =
                ((baseWave * 0.94) + shapedAverage + (carrier + accent) * (shapedEnvelope + speechLift)) *
                centerBias *
                frameWeight;
        }

        return samples;
    }

    function smoothWaveSamples(nextSamples) {
        if (displayWaveform.length !== nextSamples.length) {
            displayWaveform = nextSamples.slice();
            return;
        }

        for (let index = 0; index < nextSamples.length; index += 1) {
            displayWaveform[index] += (nextSamples[index] - displayWaveform[index]) * 0.12;
        }
    }

    function blurSamples(samples, radius) {
        const blurred = new Array(samples.length);

        for (let index = 0; index < samples.length; index += 1) {
            let sum = 0;
            let weightSum = 0;

            for (let offset = -radius; offset <= radius; offset += 1) {
                const sampleIndex = Math.min(samples.length - 1, Math.max(0, index + offset));
                const weight = radius + 1 - Math.abs(offset);
                sum += samples[sampleIndex] * weight;
                weightSum += weight;
            }

            blurred[index] = weightSum ? sum / weightSum : samples[index];
        }

        return blurred;
    }

    function createLayerSamples(baseSamples, options) {
        const { phaseOffset, frequency, sway, gain, delayMix } = options;
        const layered = new Array(baseSamples.length);

        for (let index = 0; index < baseSamples.length; index += 1) {
            const progress = index / Math.max(1, baseSamples.length - 1);
            const centerWeight = 0.4 + Math.pow(Math.sin(progress * Math.PI), 1.7) * 0.9;
            const delayedIndex = Math.max(0, index - delayMix);
            const delayedSample = baseSamples[delayedIndex];
            const modulation =
                Math.sin(progress * frequency + visualPhase * sway + phaseOffset) * 0.55 +
                Math.sin(progress * (frequency * 0.5) - visualPhase * sway * 0.65 + phaseOffset * 0.8) * 0.2;

            layered[index] = ((baseSamples[index] * 0.72 + delayedSample * 0.28) * gain + modulation * 0.72) * centerWeight;
        }

        return blurSamples(layered, 5);
    }

    function renderWaveform() {
        resizeWaveform();
        sampleAudioLevel();

        const width = waveformCanvas.width;
        const height = waveformCanvas.height;
        const ratio = window.devicePixelRatio || 1;
        const waveState = getWaveState();
        const sampleCount = 96;
        const nextSamples =
            isListening() ? createLiveSamples(sampleCount) : createIdleSamples(sampleCount);

        smoothWaveSamples(nextSamples);

        waveformContext.clearRect(0, 0, width, height);
        waveformContext.save();
        waveformContext.scale(ratio, ratio);

        const logicalWidth = width / ratio;
        const logicalHeight = height / ratio;
        const logicalCenterY = logicalHeight * 0.5;
        easedAmplitude += (waveState.amplitude - easedAmplitude) * (isSpeaking() ? 0.085 : 0.03);
        const baseAmplitude = easedAmplitude * 0.98;
        const edgeInset = logicalWidth * 0.04;
        const coreSamples = blurSamples(displayWaveform, 4);
        const backLayer = createLayerSamples(coreSamples, {
            phaseOffset: 0.35,
            frequency: 10.8,
            sway: waveState.speed * 0.45,
            gain: 0.74,
            delayMix: 4
        });
        const midLayer = createLayerSamples(coreSamples, {
            phaseOffset: 1.2,
            frequency: 13.2,
            sway: waveState.speed * 0.62,
            gain: 1,
            delayMix: 2
        });
        const frontLayer = createLayerSamples(coreSamples, {
            phaseOffset: 2.2,
            frequency: 15.6,
            sway: waveState.speed * 0.78,
            gain: 1.12,
            delayMix: 1
        });

        drawReactiveBars({
            width: logicalWidth,
            height: logicalHeight,
            samples: coreSamples,
            brightness: waveState.brightness,
            horizontalInset: edgeInset * 1.2
        });

        drawWaveLine({
            width: logicalWidth,
            centerY: logicalCenterY + 2,
        samples: backLayer,
        amplitudeScale: baseAmplitude * 0.46,
        lineWidth: 1.5,
        alpha: 0.16 * waveState.brightness,
        blur: 10,
        glow: "rgba(88, 149, 255, 0.32)",
        color: "rgba(121, 175, 255, 0.68)",
        horizontalInset: edgeInset
        });

        drawWaveLine({
        width: logicalWidth,
        centerY: logicalCenterY - 1,
        samples: midLayer,
        amplitudeScale: baseAmplitude,
        lineWidth: 2.05,
        alpha: currentVisualState === "speaking" ? 0.72 + waveState.brightness * 0.08 : 0.5,
        blur: currentVisualState === "speaking" ? 20 : 12,
        glow: currentVisualState === "speaking" ? "rgba(224, 242, 255, 0.9)" : "rgba(112, 167, 255, 0.26)",
        color: "rgba(244, 250, 255, 0.92)",
        horizontalInset: edgeInset
    });

        drawWaveLine({
        width: logicalWidth,
        centerY: logicalCenterY + 1,
        samples: frontLayer,
        amplitudeScale: baseAmplitude * 0.82,
        lineWidth: 1.7,
        alpha: currentVisualState === "speaking" ? 0.48 * waveState.brightness : 0.18,
        blur: currentVisualState === "speaking" ? 18 : 10,
        glow: currentVisualState === "speaking" ? "rgba(78, 136, 255, 0.74)" : "rgba(46, 112, 255, 0.2)",
        color: "rgba(78, 144, 255, 0.78)",
        horizontalInset: edgeInset
    });

        const radialGlow = waveformContext.createRadialGradient(
            logicalWidth * 0.5,
            logicalCenterY,
            0,
            logicalWidth * 0.5,
            logicalCenterY,
            logicalWidth * 0.28
        );
        radialGlow.addColorStop(0, `rgba(105, 160, 255, ${0.12 * waveState.brightness})`);
        radialGlow.addColorStop(1, "rgba(105, 160, 255, 0)");
        waveformContext.globalCompositeOperation = "screen";
        waveformContext.fillStyle = radialGlow;
        waveformContext.fillRect(0, 0, logicalWidth, logicalHeight);
        waveformContext.restore();

        visualPhase += 0.006 + waveState.speed * 0.004;
        animationFrameId = window.requestAnimationFrame(renderWaveform);
    }

    function stopVisualizerActivity() {
        speakingHoldUntil = 0;
        audioActivity = 0;
    }

    function syncVisualState() {
        document.body.classList.toggle("listening", isListening());
        micBtn.setAttribute("aria-pressed", String(isListening()));
    }

    window.addEventListener("resize", resizeWaveform);

    window.addEventListener("speech-state-change", async (event) => {
        sharedSpeechState.isListening = Boolean(event.detail?.isListening);
        sharedSpeechState.isSpeaking = Boolean(event.detail?.isSpeaking);
        syncVisualState();

        if (sharedSpeechState.isListening) {
            await startVisualizerAudio();
        } else {
            stopVisualizerAudio();
            stopVisualizerActivity();
        }
    });

    syncVisualState();
    resizeWaveform();
    renderWaveform();
})();

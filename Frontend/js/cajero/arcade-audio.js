(function () {
    let audioContext = null;
    let activeSoundNodes = [];

    const soundNotes = {
        dashboardSelect: [
            [659, 0, 0.055, "square", 0.032],
            [880, 0.065, 0.09, "square", 0.034]
        ],
        coinInsert: [
            [1318, 0, 0.055, "sine", 0.03],
            [1760, 0.075, 0.11, "sine", 0.038],
            [988, 0.19, 0.14, "triangle", 0.03]
        ],
        purchaseConfirm: [
            [523, 0, 0.075, "triangle", 0.032],
            [659, 0.075, 0.075, "triangle", 0.034],
            [784, 0.15, 0.075, "square", 0.032],
            [1047, 0.225, 0.16, "triangle", 0.036]
        ],
        invoicePrint: [
            [1480, 0, 0.045, "square", 0.026],
            [1480, 0.09, 0.045, "square", 0.026],
            [1244, 0.18, 0.055, "square", 0.028],
            [932, 0.28, 0.16, "sawtooth", 0.022]
        ],
        characterSelect: [
            [392, 0, 0.07, "triangle", 0.03],
            [494, 0.075, 0.07, "triangle", 0.032],
            [587, 0.15, 0.07, "square", 0.032],
            [784, 0.225, 0.14, "triangle", 0.034]
        ],
        registerClose: [
            [392, 0, 0.09, "square", 0.03],
            [262, 0.09, 0.12, "triangle", 0.034],
            [147, 0.22, 0.2, "sine", 0.036]
        ],
        productAdd: [
            [1047, 0, 0.045, "sine", 0.028],
            [784, 0.055, 0.08, "triangle", 0.032]
        ],
        customerLookup: [
            [523, 0, 0.055, "sine", 0.028],
            [784, 0.065, 0.055, "triangle", 0.03],
            [1047, 0.13, 0.105, "sine", 0.032]
        ],
        cancelAction: [
            [440, 0, 0.075, "triangle", 0.03],
            [330, 0.085, 0.12, "square", 0.028]
        ],
        invoiceSearch: [
            [1175, 0, 0.035, "square", 0.024],
            [1175, 0.075, 0.035, "square", 0.024],
            [1568, 0.15, 0.09, "triangle", 0.03]
        ],
        clearForm: [
            [740, 0, 0.055, "triangle", 0.028],
            [554, 0.065, 0.055, "triangle", 0.028],
            [415, 0.13, 0.1, "square", 0.026]
        ],
        saveClient: [
            [440, 0, 0.075, "triangle", 0.03],
            [554, 0.08, 0.075, "triangle", 0.03],
            [659, 0.16, 0.15, "square", 0.032]
        ],
        cashierGameOver: [
            [392, 0, 0.18, "square", 0.034],
            [370, 0.16, 0.18, "triangle", 0.034],
            [311, 0.34, 0.2, "sawtooth", 0.03],
            [233, 0.54, 0.24, "square", 0.032],
            [174, 0.78, 0.25, "triangle", 0.034],
            [116, 1.03, 0.28, "sawtooth", 0.028]
        ]
    };

    function stopActiveSound() {
        if (!audioContext) return;

        const stopTime = audioContext.currentTime;
        activeSoundNodes.forEach(({ oscillator, gain }) => {
            gain.gain.cancelScheduledValues(stopTime);
            gain.gain.setValueAtTime(0.0001, stopTime);
            oscillator.stop(stopTime + 0.012);
        });
        activeSoundNodes = [];
    }

    function play(soundName) {
        const notes = soundNotes[soundName];
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!notes || !AudioContextClass) return;

        if (!audioContext) {
            audioContext = new AudioContextClass();
        }

        if (audioContext.state === "suspended") {
            audioContext.resume();
        }

        stopActiveSound();

        const startTime = audioContext.currentTime;
        notes.forEach(([frequency, offset, duration, type, volume]) => {
            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();
            const noteStart = startTime + offset;
            const noteEnd = noteStart + duration;

            oscillator.type = type;
            oscillator.frequency.setValueAtTime(frequency, noteStart);
            gain.gain.setValueAtTime(0.0001, noteStart);
            gain.gain.exponentialRampToValueAtTime(volume, noteStart + 0.008);
            gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

            oscillator.connect(gain);
            gain.connect(audioContext.destination);
            oscillator.start(noteStart);
            oscillator.stop(noteEnd);
            oscillator.addEventListener("ended", () => {
                activeSoundNodes = activeSoundNodes.filter((node) => node.oscillator !== oscillator);
            });
            activeSoundNodes.push({ oscillator, gain });
        });
    }

    window.SGVArcadeAudio = Object.freeze({ play });
})();

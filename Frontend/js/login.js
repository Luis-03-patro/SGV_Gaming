// Animación de carga
const splashScreen = document.getElementById("splash-screen");
const loadingPercent = document.getElementById("loading-percent");
const pixelProgress = document.querySelector(".pixel-progress");
const pixelProgressFill = document.querySelector(".pixel-progress-fill");

if (splashScreen) {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reducedMotion ? 900 : 3400;
    const startedAt = performance.now();

    function updateSplash(now) {
        const progress = Math.min(100, Math.round(((now - startedAt) / duration) * 100));

        if (loadingPercent) loadingPercent.textContent = `${progress}%`;
        if (pixelProgress) pixelProgress.setAttribute("aria-valuenow", String(progress));
        if (pixelProgressFill) pixelProgressFill.style.width = `${progress}%`;

        if (progress < 100) {
            requestAnimationFrame(updateSplash);
        } else {
            window.setTimeout(() => {
                splashScreen.classList.add("splash-leave");
                document.body.classList.remove("splash-active");

                window.setTimeout(() => {
                    splashScreen.remove();
                }, reducedMotion ? 120 : 700);
            }, reducedMotion ? 150 : 260);
        }
    }

    requestAnimationFrame(updateSplash);
}

// Elementos del login
const loginForm = document.getElementById("login-form");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("toggle-password");
const loginButton = document.getElementById("login-button");
const message = document.getElementById("message");

let loginAudioContext = null;
let countdownTimer = null;

// Sonido
function playLoginConfirmSound() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    if (!loginAudioContext) {
        loginAudioContext = new AudioContextClass();
    }

    if (loginAudioContext.state === "suspended") {
        loginAudioContext.resume();
    }

    const startTime = loginAudioContext.currentTime;

    const notes = [
        { frequency: 440, offset: 0, duration: 0.055 },
        { frequency: 660, offset: 0.055, duration: 0.055 },
        { frequency: 880, offset: 0.11, duration: 0.09 }
    ];

    notes.forEach(({ frequency, offset, duration }) => {
        const oscillator = loginAudioContext.createOscillator();
        const gain = loginAudioContext.createGain();

        const noteStart = startTime + offset;
        const noteEnd = noteStart + duration;

        oscillator.type = "square";
        oscillator.frequency.setValueAtTime(frequency, noteStart);

        gain.gain.setValueAtTime(0.0001, noteStart);
        gain.gain.exponentialRampToValueAtTime(0.08, noteStart + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

        oscillator.connect(gain);
        gain.connect(loginAudioContext.destination);

        oscillator.start(noteStart);
        oscillator.stop(noteEnd);
    });
}

if (loginButton) {
    loginButton.addEventListener("click", playLoginConfirmSound);
}

// Mensajes
function showMessage(text, type = "") {
    if (!message) return;

    message.textContent = text;
    message.className = `message ${type}`;
}

// Mostrar y ocultar contraseña
if (togglePassword && passwordInput) {
    togglePassword.addEventListener("click", () => {
        const revealPassword = passwordInput.type === "password";

        passwordInput.type = revealPassword ? "text" : "password";

        togglePassword.setAttribute("aria-pressed", String(revealPassword));

        togglePassword.setAttribute(
            "aria-label",
            revealPassword ? "Ocultar contraseña" : "Mostrar contraseña"
        );
    });
}

// Bloqueo de intentos
function startLockCountdown(seconds) {
    let remaining = Math.max(1, Number(seconds) || 30);

    if (countdownTimer) {
        clearInterval(countdownTimer);
    }

    loginButton.disabled = true;
    usernameInput.disabled = true;
    passwordInput.disabled = true;

    function updateCountdown() {
        showMessage(
            `Inicio de sesión bloqueado. Intente nuevamente en ${remaining} segundos.`,
            "error"
        );

        if (remaining <= 0) {
            clearInterval(countdownTimer);
            countdownTimer = null;

            loginButton.disabled = false;
            usernameInput.disabled = false;
            passwordInput.disabled = false;

            showMessage("");
            return;
        }

        remaining--;
    }

    updateCountdown();
    countdownTimer = setInterval(updateCountdown, 1000);
}

// Transición de panel
function redirectToDashboard(result) {
    const role = result.role;
    const redirectUrl = result.redirect;

    showMessage(
        result.message || "Inicio de sesión exitoso.",
        "success"
    );

    loginButton.textContent = "SESIÓN INICIADA";
    loginButton.disabled = true;

    usernameInput.disabled = true;
    passwordInput.disabled = true;

    const transitionScreen = document.getElementById("dashboard-transition");

    if (transitionScreen) {
        const transitionRoleTitle = document.getElementById("transition-role-title");

        if (transitionRoleTitle) {
            transitionRoleTitle.textContent =
                role === "cajero"
                    ? "DASHBOARD CAJERO"
                    : "DASHBOARD ADMINISTRADOR";
        }

        transitionScreen.classList.toggle(
            "cashier-transition",
            role === "cajero"
        );

        transitionScreen.classList.add("transition-active");
        transitionScreen.setAttribute("aria-hidden", "false");

        const reducedMotion = window.matchMedia(
            "(prefers-reduced-motion: reduce)"
        ).matches;

        window.setTimeout(() => {
            transitionScreen.classList.add("transition-leave");
        }, reducedMotion ? 350 : 1450);

        window.setTimeout(() => {
            window.location.href = redirectUrl;
        }, reducedMotion ? 500 : 2150);

    } else {
        window.location.href = redirectUrl;
    }
}

// Inicio de Sesión
if (loginForm) {

    loginForm.addEventListener("submit", async (event) => {

        console.log("FORMULARIO ENVIANDO");

        event.preventDefault();

        const username = usernameInput.value.trim();
        const password = passwordInput.value;

        if (!username || !password) {
            showMessage("Por favor, complete todos los campos.", "error");
            return;
        }

        loginButton.disabled = true;
        loginButton.textContent = "VERIFICANDO...";

        try {
            console.log("ENVIANDO SOLICITUD A /api/login");

            const response = await fetch("/api/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    username: username,
                    password: password
                })
            });

            console.log("RESPUESTA:", response.status);

            const result = await response.json();

            console.log("DATOS RECIBIDOS:", result);

            if (response.status === 429 || result.blocked) {
                const seconds = result.remaining ?? result.remaining_seconds ?? 30;
                startLockCountdown(seconds);
                return;
            }

            if (!response.ok || !result.success) {
                showMessage(
                    result.message || "Credenciales incorrectas.",
                    "error"
                );

                loginButton.disabled = false;
                loginButton.textContent = "INICIAR SESIÓN";
                return;
            }

            if (!result.role || !result.redirect) {
                throw new Error("La respuesta del servidor está incompleta.");
            }

            redirectToDashboard(result);

        } catch (error) {
            console.error("ERROR AL INICIAR SESIÓN:", error);

            showMessage(
                "No se pudo conectar con el servidor. Intente nuevamente.",
                "error"
            );

            loginButton.disabled = false;
            loginButton.textContent = "INICIAR SESIÓN";
        }
    });

} else {
    console.error("NO SE ENCONTRÓ EL FORMULARIO login-form");
}

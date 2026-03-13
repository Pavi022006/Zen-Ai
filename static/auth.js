/**
 * Client-Side Authentication Controller
 * Simulates a backend auth database using browser localStorage.
 */

// Basic local DB mock 
const MOCK_DB_KEY = "zen_ai_users";
const ACTIVE_SESSION_KEY = "zen_ai_session";

function getUsers() {
    const data = localStorage.getItem(MOCK_DB_KEY);
    return data ? JSON.parse(data) : {};
}

function saveUser(email, name, password) {
    const users = getUsers();
    users[email] = { name, email, password };
    localStorage.setItem(MOCK_DB_KEY, JSON.stringify(users));
}

function loginUser(email, password) {
    const users = getUsers();
    const user = users[email];
    if (user && user.password === password) {
        // Build session token
        const session = {
            email: user.email,
            name: user.name,
            timestamp: new Date().getTime()
        };
        localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
        return true;
    }
    return false;
}

function getActiveSession() {
    const sessionStr = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!sessionStr) return null;
    return JSON.parse(sessionStr);
}

function logout() {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
    window.location.href = "/login.html";
}

// UI Controllers for Login Page
function switchAuthTab(tab) {
    const loginForm = document.getElementById('form-login');
    const registerForm = document.getElementById('form-register');
    const loginTab = document.getElementById('tab-login');
    const registerTab = document.getElementById('tab-register');

    if (!loginForm) return; // Not on the login page

    if (tab === 'login') {
        loginForm.style.display = 'block';
        registerForm.style.display = 'none';
        loginTab.classList.add('active');
        registerTab.classList.remove('active');
    } else {
        loginForm.style.display = 'none';
        registerForm.style.display = 'block';
        loginTab.classList.remove('active');
        registerTab.classList.add('active');
    }
}

// Bind Form Events when Document is loaded
document.addEventListener("DOMContentLoaded", () => {

    // --- LOGIN PAGE LOGIC ---
    const loginForm = document.getElementById('form-login');
    if (loginForm) {
        // If already logged in, skip login page
        if (getActiveSession()) {
            window.location.href = "/";
            return;
        }

        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const email = document.getElementById('login-email').value.trim();
            const pass = document.getElementById('login-password').value;

            if (loginUser(email, pass)) {
                window.location.href = "/"; // Go to main app
            } else {
                const err = document.getElementById('login-error');
                err.style.display = 'block';
                err.textContent = "Invalid email or password.";
            }
        });

        const registerForm = document.getElementById('form-register');
        registerForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('reg-name').value.trim();
            const email = document.getElementById('reg-email').value.trim();
            const pass = document.getElementById('reg-password').value;

            const users = getUsers();
            if (users[email]) {
                const err = document.getElementById('reg-error');
                err.style.display = 'block';
                err.textContent = "This email is already registered.";
            } else {
                saveUser(email, name, pass);
                loginUser(email, pass); // Auto login
                window.location.href = "/"; // Go to main app
            }
        });
    }

    // --- MAIN APP (INDEX) LOGIC ---
    const appHeader = document.querySelector('.header p.subtitle');
    if (appHeader) {
        // Guard check on the main app
        const session = getActiveSession();
        if (!session && !window.location.pathname.includes('login.html')) {
            window.location.href = "/login.html";
            return;
        }

        // Render user profile indicator in header
        if (session) {
            const userPlate = document.createElement('div');
            userPlate.style.display = "flex";
            userPlate.style.alignItems = "center";
            userPlate.style.gap = "1rem";
            userPlate.innerHTML = `
                <div style="text-align: right; line-height: 1.2;">
                    <strong style="color: var(--text); font-size: 0.9rem; display:block;">${session.name}</strong>
                    <span style="color: var(--text-muted); font-size: 0.8rem;">${session.email}</span>
                </div>
                <button onclick="logout()" class="secondary-btn" style="padding: 0.4rem 0.8rem; font-size: 0.8rem; border-color: rgba(235, 64, 52, 0.4); color: #eb4034;">Logout</button>
            `;

            // Inject next to subtitle
            const titleRow = document.querySelector('.header');
            titleRow.style.display = "flex";
            titleRow.style.justifyContent = "space-between";
            titleRow.style.alignItems = "center";
            titleRow.appendChild(userPlate);
        }
    }
});

// Auth & Credits Initialization Script
// This script initializes the auth and credits services and updates the UI
// Load this as a module script in your HTML pages

import { authService } from './auth.js';
import { creditsService } from './credits.js';
import { testResultsService } from './testResultsService.js';

// Initialize on page load
async function initializeAuth() {
    try {
        await authService.initialize();

        // Update nav UI if user is logged in
        updateNavUI();

        // Dispatch authStateChanged for initial auth state
        // This allows other scripts to react to already-authenticated users on first page load
        const user = authService.getUser();
        const profile = authService.getProfile();
        window.dispatchEvent(new CustomEvent('authStateChanged', {
            detail: { user, profile }
        }));
    } catch (error) {
        // Silent fail - auth errors handled elsewhere
    }
}

// Update navigation UI based on auth state
function updateNavUI() {
    const user = authService.getUser();
    const profile = authService.getProfile();

    const navCredits = document.getElementById('navCredits');
    const navCreditsAmount = document.getElementById('navCreditsAmount');
    const userMenuLoggedIn = document.getElementById('userMenuLoggedIn');
    const userMenuLoggedOut = document.getElementById('userMenuLoggedOut');
    const userAvatar = document.getElementById('userAvatar');
    const userName = document.getElementById('userName');

    // Mobile elements
    const mobileUserLoggedIn = document.getElementById('mobileUserLoggedIn');
    const mobileUserLoggedOut = document.getElementById('mobileUserLoggedOut');
    const mobileUserAvatar = document.getElementById('mobileUserAvatar');
    const mobileUserName = document.getElementById('mobileUserName');
    const mobileUserEmail = document.getElementById('mobileUserEmail');
    const mobileCreditsAmount = document.getElementById('mobileCreditsAmount');

    // User is logged in (show logged in UI even if profile is loading)
    if (user) {
        const initial = (profile?.full_name || user.email || 'U').charAt(0).toUpperCase();
        const displayName = profile?.full_name || user.email?.split('@')[0] || 'User';
        const credits = profile?.credits?.toFixed(1) || '0';

        // Desktop - Show user menu, hide login buttons
        if (navCredits) {
            navCredits.classList.remove('hidden');
            navCredits.classList.add('flex');
        }
        if (navCreditsAmount) navCreditsAmount.textContent = credits;
        if (userMenuLoggedIn) {
            userMenuLoggedIn.classList.remove('hidden');
            userMenuLoggedIn.classList.add('flex');
        }
        if (userMenuLoggedOut) {
            userMenuLoggedOut.classList.add('hidden');
            userMenuLoggedOut.classList.remove('flex');
        }
        if (userAvatar) userAvatar.textContent = initial;
        if (userName) userName.textContent = displayName;

        // Mobile - Show user section, hide login buttons
        if (mobileUserLoggedIn) mobileUserLoggedIn.classList.remove('hidden');
        if (mobileUserLoggedOut) mobileUserLoggedOut.classList.add('hidden');
        if (mobileUserAvatar) mobileUserAvatar.textContent = initial;
        if (mobileUserName) mobileUserName.textContent = displayName;
        if (mobileUserEmail) mobileUserEmail.textContent = user.email || '';
        if (mobileCreditsAmount) mobileCreditsAmount.textContent = credits;
    } else {
        // User is logged out - Show login buttons, hide user menu
        if (navCredits) {
            navCredits.classList.add('hidden');
            navCredits.classList.remove('flex');
        }
        if (userMenuLoggedIn) {
            userMenuLoggedIn.classList.add('hidden');
            userMenuLoggedIn.classList.remove('flex');
        }
        if (userMenuLoggedOut) {
            userMenuLoggedOut.classList.remove('hidden');
            userMenuLoggedOut.classList.add('flex');
        }

        // Mobile
        if (mobileUserLoggedIn) mobileUserLoggedIn.classList.add('hidden');
        if (mobileUserLoggedOut) mobileUserLoggedOut.classList.remove('hidden');
    }
}

// Listen for auth state changes
window.addEventListener('authStateChanged', () => {
    updateNavUI();
});

// Listen for credit updates
window.addEventListener('creditsUpdated', () => {
    updateNavUI();
});

// ============================================
// INACTIVITY TIMEOUT (1 hour = 3600000 ms)
// ============================================
const INACTIVITY_TIMEOUT = 60 * 60 * 1000; // 1 hour in milliseconds
let inactivityTimer = null;

function resetInactivityTimer() {
    if (inactivityTimer) clearTimeout(inactivityTimer);

    // Only set timer if user is logged in
    if (authService.isAuthenticated()) {
        inactivityTimer = setTimeout(async () => {
            await authService.signOut();
            alert('Your session has expired due to inactivity. Please log in again.');
            window.location.href = '/login/login.html';
        }, INACTIVITY_TIMEOUT);
    }
}

// Reset timer on any user activity
const activityEvents = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'click'];
activityEvents.forEach(event => {
    document.addEventListener(event, resetInactivityTimer, { passive: true });
});

// Start timer on page load if logged in
window.addEventListener('authStateChanged', () => {
    resetInactivityTimer();
});

// Handle logout buttons
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('logoutBtn')?.addEventListener('click', async () => {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        const result = await authService.signOut();
        if (result.success) {
            window.location.href = '/login/login.html';
        }
    });

    document.getElementById('mobileLogoutBtn')?.addEventListener('click', async () => {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        const result = await authService.signOut();
        if (result.success) {
            window.location.href = '/login/login.html';
        }
    });

    // Start inactivity timer on page load
    resetInactivityTimer();
});

// Initialize
initializeAuth();

// Export for use in other modules
export { initializeAuth, updateNavUI };

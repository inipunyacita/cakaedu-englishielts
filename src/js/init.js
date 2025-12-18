// Auth & Credits Initialization Script
// This script initializes the auth and credits services and updates the UI
// Load this as a module script in your HTML pages

import { authService } from './auth.js';
import { creditsService } from './credits.js';

// Initialize on page load
async function initializeAuth() {
    try {
        await authService.initialize();
        console.log('Auth initialized', authService.isAuthenticated() ? 'User logged in' : 'User not logged in');

        // Update nav UI if user is logged in
        updateNavUI();
    } catch (error) {
        console.error('Failed to initialize auth:', error);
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

    if (user && profile) {
        // User is logged in
        const initial = (profile.full_name || user.email || 'U').charAt(0).toUpperCase();
        const displayName = profile.full_name || user.email?.split('@')[0] || 'User';
        const credits = profile.credits?.toFixed(1) || '0';

        // Desktop
        navCredits?.classList.remove('hidden');
        navCredits?.classList.add('flex');
        if (navCreditsAmount) navCreditsAmount.textContent = credits;
        userMenuLoggedIn?.classList.remove('hidden');
        userMenuLoggedIn?.classList.add('flex');
        userMenuLoggedOut?.classList.add('hidden');
        userMenuLoggedOut?.classList.remove('flex');
        if (userAvatar) userAvatar.textContent = initial;
        if (userName) userName.textContent = displayName;

        // Mobile
        mobileUserLoggedIn?.classList.remove('hidden');
        mobileUserLoggedOut?.classList.add('hidden');
        if (mobileUserAvatar) mobileUserAvatar.textContent = initial;
        if (mobileUserName) mobileUserName.textContent = displayName;
        if (mobileUserEmail) mobileUserEmail.textContent = user.email || '';
        if (mobileCreditsAmount) mobileCreditsAmount.textContent = credits;
    } else {
        // User is logged out
        navCredits?.classList.add('hidden');
        navCredits?.classList.remove('flex');
        userMenuLoggedIn?.classList.add('hidden');
        userMenuLoggedIn?.classList.remove('flex');
        userMenuLoggedOut?.classList.remove('hidden');
        userMenuLoggedOut?.classList.add('flex');

        // Mobile
        mobileUserLoggedIn?.classList.add('hidden');
        mobileUserLoggedOut?.classList.remove('hidden');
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

// Handle logout buttons
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('logoutBtn')?.addEventListener('click', async () => {
        const result = await authService.signOut();
        if (result.success) {
            window.location.href = '/login/login.html';
        }
    });

    document.getElementById('mobileLogoutBtn')?.addEventListener('click', async () => {
        const result = await authService.signOut();
        if (result.success) {
            window.location.href = '/login/login.html';
        }
    });
});

// Initialize
initializeAuth();

// Export for use in other modules
export { initializeAuth, updateNavUI };

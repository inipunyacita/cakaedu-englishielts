// Authentication Service using Supabase
import { supabase } from './supabase.config.js';

class AuthService {
    constructor() {
        this.user = null;
        this.profile = null;
        this.initialized = false;
    }

    /**
     * Initialize auth state and listen for changes
     */
    async initialize() {
        if (this.initialized) return this.user;

        try {
            // Get current session
            const { data: { session }, error } = await supabase.auth.getSession();
            if (session) {
                this.user = session.user;
                await this.fetchProfile();
            }

            // Listen for auth state changes
            supabase.auth.onAuthStateChange(async (event, session) => {
                console.log('Auth state changed:', event);
                if (session) {
                    this.user = session.user;
                    await this.fetchProfile();
                } else {
                    this.user = null;
                    this.profile = null;
                }
                // Dispatch custom event for UI updates
                window.dispatchEvent(new CustomEvent('authStateChanged', {
                    detail: { user: this.user, profile: this.profile }
                }));
            });

            this.initialized = true;
            return this.user;
        } catch (error) {
            console.error('Auth initialization error:', error);
            return null;
        }
    }

    /**
     * Fetch user profile from database
     */
    async fetchProfile() {
        console.log('[Auth] fetchProfile called, user:', this.user?.id);
        if (!this.user) return null;

        try {
            console.log('[Auth] Querying user_profiles...');
            const { data, error } = await supabase
                .from('user_profiles')
                .select('*')
                .eq('id', this.user.id)
                .single();
            console.log('[Auth] Query completed. data:', data, 'error:', error);

            if (error) {
                console.error('Error fetching profile:', error);
                // Profile might not exist yet, create it
                if (error.code === 'PGRST116') {
                    return await this.createProfile();
                }
                return null;
            }

            this.profile = data;
            return data;
        } catch (error) {
            console.error('Profile fetch error:', error);
            return null;
        }
    }

    /**
     * Create user profile if it doesn't exist
     */
    async createProfile() {
        if (!this.user) return null;

        try {
            const { data, error } = await supabase
                .from('user_profiles')
                .insert({
                    id: this.user.id,
                    email: this.user.email,
                    full_name: this.user.user_metadata?.full_name || '',
                    credits: 0.5  // Free signup credits
                })
                .select()
                .single();

            if (error) {
                console.error('Error creating profile:', error);
                return null;
            }

            // Record signup bonus transaction
            await supabase
                .from('credit_transactions')
                .insert({
                    user_id: this.user.id,
                    amount: 0.5,
                    type: 'signup_bonus',
                    description: 'Welcome bonus credits'
                });

            this.profile = data;
            return data;
        } catch (error) {
            console.error('Profile creation error:', error);
            return null;
        }
    }

    /**
     * Sign up with email and password
     */
    async signUp(email, password, fullName) {
        try {
            const { data, error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        full_name: fullName
                    }
                }
            });

            if (error) throw error;

            return { success: true, user: data.user, message: 'Account created! Please check your email to verify.' };
        } catch (error) {
            console.error('Signup error:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Sign in with email and password
     */
    async signIn(email, password) {
        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email,
                password
            });

            if (error) throw error;

            this.user = data.user;
            await this.fetchProfile();

            return { success: true, user: data.user };
        } catch (error) {
            console.error('Login error:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Sign out
     */
    async signOut() {
        try {
            const { error } = await supabase.auth.signOut();
            if (error) throw error;

            this.user = null;
            this.profile = null;

            return { success: true };
        } catch (error) {
            console.error('Logout error:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Check if user is logged in
     */
    isAuthenticated() {
        return this.user !== null;
    }

    /**
     * Get current user
     */
    getUser() {
        return this.user;
    }

    /**
     * Get current user profile
     */
    getProfile() {
        return this.profile;
    }

    /**
     * Get user's credit balance
     */
    getCredits() {
        return this.profile?.credits || 0;
    }

    /**
     * Refresh user profile (to get updated credits)
     */
    async refreshProfile() {
        return await this.fetchProfile();
    }

    /**
     * Request password reset
     */
    async resetPassword(email) {
        try {
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: `${window.location.origin}/reset-password`
            });

            if (error) throw error;

            return { success: true, message: 'Password reset email sent!' };
        } catch (error) {
            console.error('Password reset error:', error);
            return { success: false, error: error.message };
        }
    }
}

// Export singleton instance
export const authService = new AuthService();

// Also expose globally for non-module scripts
window.authService = authService;

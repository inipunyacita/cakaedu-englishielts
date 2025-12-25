// Credits Service using Supabase
import { supabase } from './supabase.config.js';
import { authService } from './auth.js';

class CreditsService {
    constructor() {
        this.CREDITS_PER_TEST = 1.5;
    }

    /**
     * Get user's current credit balance
     */
    async getBalance() {
        console.log('[Credits] getBalance called');
        // Use cached profile first to avoid stale connection issues
        // The actual credit check happens in the RPC function when deducting
        let profile = authService.getProfile();

        // Only refresh if no cached profile (first load)
        if (!profile) {
            console.log('[Credits] No cached profile, refreshing...');
            profile = await authService.refreshProfile();
        }

        console.log('[Credits] Using profile credits:', profile?.credits);
        return profile?.credits || 0;
    }

    /**
     * Check if user has enough credits for a test
     */
    async hasEnoughCredits(requiredCredits = this.CREDITS_PER_TEST) {
        const balance = await this.getBalance();
        return balance >= requiredCredits;
    }

    /**
     * Validate credits before starting a test
     * Returns an object with success status and appropriate message
     */
    async validateForTest(testType = 'speaking', requiredCredits = null) {
        console.log('[Credits] validateForTest called');
        const user = authService.getUser();
        console.log('[Credits] user:', user ? 'logged in' : 'null');

        if (!user) {
            return {
                success: false,
                error: 'Please login to take a test',
                code: 'NOT_AUTHENTICATED',
                redirectTo: '/login/login.html'
            };
        }

        console.log('[Credits] Getting balance...');
        const balance = await this.getBalance();
        console.log('[Credits] Balance:', balance);

        // Use provided amount or default
        const required = requiredCredits !== null ? requiredCredits : this.CREDITS_PER_TEST;

        if (balance < required) {
            return {
                success: false,
                error: `Insufficient credits. You have ${balance.toFixed(1)} credits but need ${required}.`,
                code: 'INSUFFICIENT_CREDITS',
                currentBalance: balance,
                required: required,
                redirectTo: '/pricing/pricing.html'
            };
        }

        return {
            success: true,
            currentBalance: balance
        };
    }

    /**
     * Deduct credits when starting a test - uses RPC function for CORS compatibility
     */
    async deductCredits(amount, testType, sessionId) {
        const user = authService.getUser();
        if (!user) {
            return { success: false, error: 'User not authenticated' };
        }

        try {
            console.log('[Credits] Calling deduct_credits RPC...');

            // Add timeout to prevent hanging on stale connections
            const timeoutMs = 10000; // 10 seconds
            const rpcPromise = supabase.rpc('deduct_credits', {
                p_user_id: user.id,
                p_amount: amount,
                p_test_type: testType,
                p_session_id: sessionId
            });

            const timeoutPromise = new Promise((_, reject) =>
                setTimeout(() => reject(new Error('Connection timeout - please refresh the page and try again')), timeoutMs)
            );

            const { data, error } = await Promise.race([rpcPromise, timeoutPromise]);
            console.log('[Credits] RPC completed');

            if (error) {
                console.error('RPC error:', error);
                throw error;
            }

            console.log('RPC result:', data);

            // Check if the function returned success
            if (!data.success) {
                return {
                    success: false,
                    error: data.error || 'Failed to deduct credits'
                };
            }

            // Update cached profile with new balance directly (avoid refreshProfile which can hang)
            const currentProfile = authService.getProfile();
            if (currentProfile) {
                currentProfile.credits = data.newBalance;
            }

            // Dispatch event to update UI
            window.dispatchEvent(new CustomEvent('creditsUpdated', {
                detail: { newBalance: data.newBalance, deducted: amount }
            }));

            return {
                success: true,
                newBalance: data.newBalance,
                deducted: amount
            };
        } catch (error) {
            console.error('Credit deduction error:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Add credits to user account (after purchase)
     */
    async addCredits(amount, stripePaymentId) {
        const user = authService.getUser();
        if (!user) {
            return { success: false, error: 'User not authenticated' };
        }

        try {
            const balance = await this.getBalance();
            const newBalance = balance + amount;

            const { error: updateError } = await supabase
                .from('user_profiles')
                .update({
                    credits: newBalance,
                    updated_at: new Date().toISOString()
                })
                .eq('id', user.id);

            if (updateError) throw updateError;

            await supabase
                .from('credit_transactions')
                .insert({
                    user_id: user.id,
                    amount: amount,
                    type: 'purchase',
                    description: `Purchased ${amount} credits`,
                    stripe_payment_id: stripePaymentId
                });

            await authService.refreshProfile();

            window.dispatchEvent(new CustomEvent('creditsUpdated', {
                detail: { newBalance, added: amount }
            }));

            return {
                success: true,
                newBalance: newBalance,
                added: amount
            };
        } catch (error) {
            console.error('Credit addition error:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Get user's credit transaction history
     */
    async getTransactionHistory(limit = 20) {
        const user = authService.getUser();
        if (!user) return [];

        const { data, error } = await supabase
            .from('credit_transactions')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) {
            console.error('Error fetching transactions:', error);
            return [];
        }

        return data;
    }

    /**
     * Mark a test session as completed
     */
    async completeTestSession(sessionId) {
        try {
            const { error } = await supabase
                .from('test_sessions')
                .update({
                    status: 'completed',
                    completed_at: new Date().toISOString()
                })
                .eq('session_id', sessionId);

            if (error) throw error;

            return { success: true };
        } catch (error) {
            console.error('Error completing session:', error);
            return { success: false, error: error.message };
        }
    }
}

// Export singleton instance
export const creditsService = new CreditsService();

// Also expose globally for non-module scripts
window.creditsService = creditsService;

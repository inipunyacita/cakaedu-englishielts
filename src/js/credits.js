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
        const profile = await authService.refreshProfile();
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
    async validateForTest(testType = 'speaking') {
        const user = authService.getUser();

        if (!user) {
            return {
                success: false,
                error: 'Please login to take a test',
                code: 'NOT_AUTHENTICATED',
                redirectTo: '/login/login.html'
            };
        }

        const balance = await this.getBalance();

        if (balance < this.CREDITS_PER_TEST) {
            return {
                success: false,
                error: `Insufficient credits. You have ${balance.toFixed(1)} credits but need ${this.CREDITS_PER_TEST}.`,
                code: 'INSUFFICIENT_CREDITS',
                currentBalance: balance,
                required: this.CREDITS_PER_TEST,
                redirectTo: '/pricing/pricing.html'
            };
        }

        return {
            success: true,
            currentBalance: balance
        };
    }

    /**
     * Deduct credits when starting a test
     */
    async deductCredits(amount, testType, sessionId) {
        const user = authService.getUser();
        if (!user) {
            return { success: false, error: 'User not authenticated' };
        }

        try {
            // 1. Check current balance (fresh from DB)
            const balance = await this.getBalance();
            if (balance < amount) {
                return {
                    success: false,
                    error: 'Insufficient credits',
                    currentBalance: balance,
                    required: amount
                };
            }

            // 2. Deduct credits from user profile
            const newBalance = balance - amount;
            const { error: updateError } = await supabase
                .from('user_profiles')
                .update({
                    credits: newBalance,
                    updated_at: new Date().toISOString()
                })
                .eq('id', user.id);

            if (updateError) throw updateError;

            // 3. Record the transaction
            await supabase
                .from('credit_transactions')
                .insert({
                    user_id: user.id,
                    amount: -amount,
                    type: 'test_deduction',
                    description: `${testType} test`,
                    test_session_id: sessionId
                });

            // 4. Create test session record
            await supabase
                .from('test_sessions')
                .insert({
                    user_id: user.id,
                    session_id: sessionId,
                    test_type: testType,
                    credits_used: amount,
                    status: 'active'
                });

            // 5. Refresh profile to update UI
            await authService.refreshProfile();

            // 6. Dispatch event to update UI
            window.dispatchEvent(new CustomEvent('creditsUpdated', {
                detail: { newBalance, deducted: amount }
            }));

            return {
                success: true,
                newBalance: newBalance,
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

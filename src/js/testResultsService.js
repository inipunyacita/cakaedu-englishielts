// Test Results Service - Fetch latest test scores from Supabase
import { supabase } from './supabase.config.js';
import { authService } from './auth.js';

class TestResultsService {
    constructor() {
        this.pollIntervalMs = 3000; // 3 seconds between polls
        this.maxAttempts = 10; // Max 30 seconds of polling
    }

    /**
     * Get the latest scored test result for current user
     * @returns {Object|null} Test result with scores or null if not found
     */
    async getLatestResult() {
        const user = authService.getUser();
        if (!user) {
            return { success: false, error: 'User not authenticated' };
        }

        try {
            const { data, error } = await supabase
                .from('exam_states')
                .select('session_id, pronunciation_score, fluency_score, grammar_score, lexical_score, overall_score, scoring_status')
                .eq('user_id', user.id)
                .eq('scoring_status', 'completed')
                .order('last_updated', { ascending: false })
                .limit(1)
                .single();

            if (error) {
                if (error.code === 'PGRST116') {
                    // No rows found
                    return { success: false, error: 'No scored tests found', notReady: true };
                }
                throw error;
            }

            return {
                success: true,
                data: {
                    pronunciation_score: data.pronunciation_score,
                    fluency_score: data.fluency_score,
                    grammar_score: data.grammar_score,
                    lexical_score: data.lexical_score,
                    overall_score: data.overall_score
                }
            };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    /**
     * Poll for latest results until scoring is complete
     * @param {Function} onProgress - Callback for progress updates
     * @returns {Object} Test result or error
     */
    async pollForResults(onProgress) {
        let attempts = 0;

        while (attempts < this.maxAttempts) {
            attempts++;

            if (onProgress) {
                onProgress({
                    attempt: attempts,
                    maxAttempts: this.maxAttempts,
                    message: `Checking for results... (${attempts}/${this.maxAttempts})`
                });
            }

            const result = await this.getLatestResult();

            if (result.success) {
                return result;
            }

            if (!result.notReady) {
                // Actual error, not just "not ready yet"
                return result;
            }

            // Wait before next attempt
            await new Promise(resolve => setTimeout(resolve, this.pollIntervalMs));
        }

        return {
            success: false,
            error: 'Scoring is still in progress. Please try again in a moment.',
            timeout: true
        };
    }
}

// Export singleton instance
export const testResultsService = new TestResultsService();

// Also expose globally for non-module scripts
window.testResultsService = testResultsService;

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
            // Get latest test with any scores (not just completed scoring_status)
            // Use .limit(1) instead of .single() to avoid error when no rows exist
            const { data, error } = await supabase
                .from('exam_states')
                .select('session_id, pronunciation_score, fluency_score, grammar_score, lexical_score, overall_score, scoring_status')
                .eq('user_id', user.id)
                .order('last_updated', { ascending: false })
                .limit(1);

            if (error) {
                throw error;
            }

            // Check if we got any results
            if (!data || data.length === 0) {
                // No tests found - this is normal for new users
                return { success: false, noData: true };
            }

            const latestTest = data[0];

            // Check if any scores exist (not all null)
            const hasScores = latestTest.pronunciation_score !== null ||
                latestTest.fluency_score !== null ||
                latestTest.grammar_score !== null ||
                latestTest.lexical_score !== null;

            if (!hasScores) {
                // Test exists but no scores yet
                return { success: false, noData: true };
            }

            return {
                success: true,
                data: {
                    pronunciation_score: latestTest.pronunciation_score,
                    fluency_score: latestTest.fluency_score,
                    grammar_score: latestTest.grammar_score,
                    lexical_score: latestTest.lexical_score,
                    overall_score: latestTest.overall_score
                }
            };
        } catch (error) {
            console.log('[TestResultsService] Error fetching results:', error.message);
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

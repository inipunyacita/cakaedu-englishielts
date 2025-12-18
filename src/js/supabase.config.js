// Supabase Configuration
// Using CDN approach for better compatibility with existing non-module scripts

// Import from CDN
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const supabaseUrl = 'https://psdamjncrvusdywcread.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBzZGFtam5jcnZ1c2R5d2NyZWFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU5NDkzNTksImV4cCI6MjA4MTUyNTM1OX0.WLr9zYQJnJPJpjWZp7B47rYGn-xjPUdz9RBxGeVWb0M';

// Create and export supabase client
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Also expose globally for non-module scripts
window.supabase = supabase;
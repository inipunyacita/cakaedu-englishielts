// Supabase Configuration
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://psdamjncrvusdywcread.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBzZGFtam5jcnZ1c2R5d2NyZWFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU5NDkzNTksImV4cCI6MjA4MTUyNTM1OX0.WLr9zYQJnJPJpjWZp7B47rYGn-xjPUdz9RBxGeVWb0M';

// Custom storage using sessionStorage (clears when browser closes)
const sessionStorageAdapter = {
    getItem: (key) => sessionStorage.getItem(key),
    setItem: (key, value) => sessionStorage.setItem(key, value),
    removeItem: (key) => sessionStorage.removeItem(key)
};

// Create Supabase client with session-based auth
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        storage: sessionStorageAdapter  // Use sessionStorage instead of localStorage
    },
    global: {
        headers: {
            'apikey': supabaseAnonKey
        }
    }   
});

// Also expose globally for non-module scripts
window.supabase = supabase;

console.log('Supabase client created (session-based auth):', !!supabase);
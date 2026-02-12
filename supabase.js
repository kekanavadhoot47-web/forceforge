
// supabase.js
// Put your Supabase URL and anon key here
// Usage: import { supabase } from "./supabase.js";

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";

const SUPABASE_URL = "https://apqeslvkxdkortrhtlnd.supabase.co "; // <-- replace
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFwcWVzbHZreGRrb3J0cmh0bG5kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA4Mjg1NDksImV4cCI6MjA4NjQwNDU0OX0.AkHLy091VzR8Qx8UhGWOoeI-VM9i2nzg5uYmCvOl3gY"; // <-- replace

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Optional helper: get currently logged user quickly
export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    console.error("getUser error:", error);
    return null;
  }
  return data?.user ?? null;
}

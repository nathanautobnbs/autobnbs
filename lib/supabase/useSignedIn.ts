"use client";

import { useEffect, useState } from "react";
import { publicSupabaseConfig } from "./config";
import { browserSupabase } from "./browser";

// Whether someone is logged in, kept current as they log in or out (in
// this tab or another). null until known.
export function useSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    if (!publicSupabaseConfig()) {
      setSignedIn(false);
      return;
    }
    const supabase = browserSupabase();
    supabase.auth
      .getSession()
      .then(({ data }) => setSignedIn(!!data.session))
      .catch(() => setSignedIn(false));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, []);

  return signedIn;
}

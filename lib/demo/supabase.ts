"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

// An in-memory stand-in for the browser Supabase client, for the made-up
// demo account (see ./install.ts). It covers only what the dashboard's
// repositories use: select/upsert/update/delete with eq/in/like filters,
// order, range, maybeSingle, the replace_bookings RPC and getSession. No
// request leaves the browser, and everything resets on reload.

export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

type Filter = (row: Row) => boolean;
type Result = { data: unknown; error: null; count?: number };

// The columns each table's upserts conflict on, when the call doesn't say.
const PRIMARY_KEYS: Record<string, string[]> = {
  host_details: ["user_id"],
  listing_drafts: ["user_id"],
  house_info: ["user_id", "property_id"],
  ai_settings: ["user_id", "property_id"],
  job_statuses: ["user_id", "job_id"],
  usage_counters: ["user_id", "metric", "month"],
};

const likeToRegExp = (pattern: string) =>
  new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`);

class Query implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private action: "select" | "upsert" | "insert" | "update" | "delete" = "select";
  private payload: Row[] = [];
  private patch: Row = {};
  private conflict: string[] | null = null;
  private orders: { column: string; ascending: boolean }[] = [];
  private window: [number, number] | null = null;
  private single = false;

  constructor(
    private tables: Tables,
    private table: string,
    private userId: string,
  ) {}

  select() {
    return this;
  }
  upsert(rows: Row | Row[], options?: { onConflict?: string }) {
    this.action = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.conflict = options?.onConflict ? options.onConflict.split(",").map((c) => c.trim()) : null;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.action = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(patch: Row) {
    this.action = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.action = "delete";
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((r) => r[column] === value);
    return this;
  }
  neq(column: string, value: unknown) {
    this.filters.push((r) => r[column] !== value);
    return this;
  }
  gte(column: string, value: string | number) {
    this.filters.push((r) => r[column] != null && (r[column] as string | number) >= value);
    return this;
  }
  gt(column: string, value: string | number) {
    this.filters.push((r) => r[column] != null && (r[column] as string | number) > value);
    return this;
  }
  lte(column: string, value: string | number) {
    this.filters.push((r) => r[column] != null && (r[column] as string | number) <= value);
    return this;
  }
  lt(column: string, value: string | number) {
    this.filters.push((r) => r[column] != null && (r[column] as string | number) < value);
    return this;
  }
  is(column: string, value: null | boolean) {
    this.filters.push((r) => (value === null ? r[column] == null : r[column] === value));
    return this;
  }
  in(column: string, values: unknown[]) {
    this.filters.push((r) => values.includes(r[column]));
    return this;
  }
  like(column: string, pattern: string) {
    const re = likeToRegExp(pattern);
    this.filters.push((r) => re.test(String(r[column] ?? "")));
    return this;
  }
  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push({ column, ascending: options?.ascending ?? true });
    return this;
  }
  range(from: number, to: number) {
    this.window = [from, to];
    return this;
  }
  limit(n: number) {
    this.window = [0, n - 1];
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }

  private rows(): Row[] {
    return (this.tables[this.table] ??= []);
  }

  private run(): Result {
    const all = this.rows();
    const matches = (r: Row) => this.filters.every((f) => f(r));

    if (this.action === "upsert" || this.action === "insert") {
      const keys = this.conflict ?? PRIMARY_KEYS[this.table] ?? ["id"];
      for (const incoming of this.payload) {
        const row: Row = { user_id: this.userId, created_at: new Date().toISOString(), ...incoming };
        const at = this.action === "upsert" ? all.findIndex((r) => keys.every((k) => r[k] === row[k])) : -1;
        if (at >= 0) all[at] = { ...all[at], ...incoming };
        else all.push(row);
      }
      return { data: null, error: null };
    }
    if (this.action === "update") {
      all.forEach((r, i) => matches(r) && (all[i] = { ...r, ...this.patch }));
      return { data: null, error: null };
    }
    if (this.action === "delete") {
      this.tables[this.table] = all.filter((r) => !matches(r));
      return { data: null, error: null };
    }

    let found = all.filter(matches);
    if (this.orders.length) {
      found = [...found].sort((a, b) => {
        for (const { column, ascending } of this.orders) {
          const x = String(a[column] ?? "");
          const y = String(b[column] ?? "");
          if (x !== y) return (x < y ? -1 : 1) * (ascending ? 1 : -1);
        }
        return 0;
      });
    }
    if (this.window) found = found.slice(this.window[0], this.window[1] + 1);
    const copy = structuredClone(found);
    return { data: this.single ? copy[0] ?? null : copy, error: null };
  }

  then<A = Result, B = never>(
    onfulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => this.run())
      .then(onfulfilled, onrejected);
  }
}

export function createDemoSupabase(tables: Tables, user: { id: string; email: string }): SupabaseClient {
  const session = {
    access_token: "demo",
    refresh_token: "demo",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {} },
  };

  const client = {
    from: (table: string) => new Query(tables, table, user.id),
    async rpc(name: string, args: Row) {
      if (name === "replace_bookings") {
        const propertyId = args.p_property_id as string;
        const bookings = (args.p_bookings as { uid: string; start: string; end: string; kind: string }[]) ?? [];
        tables.bookings = [
          ...(tables.bookings ?? []).filter((b) => b.property_id !== propertyId),
          ...bookings.map((b, i) => ({
            id: `${propertyId}-${i}`,
            user_id: user.id,
            property_id: propertyId,
            uid: b.uid,
            start_date: b.start,
            end_date: b.end,
            kind: b.kind,
          })),
        ];
        return { data: null, error: null };
      }
      return { data: null, error: { message: `Demo: no RPC called ${name}` } };
    },
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => ({ data: { user: session.user }, error: null }),
      onAuthStateChange(callback: (event: string, s: typeof session) => void) {
        window.setTimeout(() => callback("SIGNED_IN", session), 0);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      signOut: async () => ({ error: null }),
    },
  };
  return client as unknown as SupabaseClient;
}

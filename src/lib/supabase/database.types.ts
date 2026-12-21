/**
 * Database types for supabase/migrations/*.sql.
 * Same shape as `npx supabase gen types typescript --linked`; regenerate after schema changes.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type JsonObject = { [key: string]: Json | undefined };

export type MemberRole = 'admin' | 'manager' | 'employee';

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '12';
  };
  public: {
    Tables: {
      workspaces: {
        Row: {
          id: string;
          slug: string;
          name: string;
          is_demo: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          is_demo?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          is_demo?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      workspace_members: {
        Row: {
          workspace_id: string;
          user_id: string;
          email: string;
          display_name: string;
          role: MemberRole;
          emp_code: string | null;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          workspace_id: string;
          user_id: string;
          email: string;
          display_name?: string;
          role?: MemberRole;
          emp_code?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          display_name?: string;
          role?: MemberRole;
          emp_code?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'workspace_members_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      apps: {
        Row: { app_key: string; name: string };
        Insert: { app_key: string; name: string };
        Update: { app_key?: string; name?: string };
        Relationships: [];
      };
      app_modules: {
        Row: { app_key: string; module: string; perm_module: string };
        Insert: { app_key: string; module: string; perm_module: string };
        Update: { app_key?: string; module?: string; perm_module?: string };
        Relationships: [
          {
            foreignKeyName: 'app_modules_app_key_fkey';
            columns: ['app_key'];
            isOneToOne: false;
            referencedRelation: 'apps';
            referencedColumns: ['app_key'];
          },
        ];
      };
      member_app_access: {
        Row: {
          workspace_id: string;
          user_id: string;
          app_key: string;
          grants: Json;
          menus: Json | null;
          updated_at: string;
        };
        Insert: {
          workspace_id: string;
          user_id: string;
          app_key: string;
          grants?: Json;
          menus?: Json | null;
          updated_at?: string;
        };
        Update: {
          grants?: Json;
          menus?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: 'member_app_access_workspace_id_user_id_fkey';
            columns: ['workspace_id', 'user_id'];
            isOneToOne: false;
            referencedRelation: 'workspace_members';
            referencedColumns: ['workspace_id', 'user_id'];
          },
        ];
      };
      workspace_settings: {
        Row: {
          workspace_id: string;
          app_key: string;
          data: Json;
          version: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          workspace_id: string;
          app_key: string;
          data?: Json;
          version?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          data?: Json;
        };
        Relationships: [];
      };
      workspace_secrets: {
        Row: {
          workspace_id: string;
          app_key: string;
          data: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          workspace_id: string;
          app_key: string;
          data?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          data?: Json;
        };
        Relationships: [];
      };
      records: {
        Row: {
          workspace_id: string;
          app_key: string;
          module: string;
          id: string;
          data: Json;
          rev: number;
          deleted: boolean;
          created_at: string;
          updated_at: string;
          created_by: string | null;
          updated_by: string | null;
        };
        Insert: {
          workspace_id: string;
          app_key: string;
          module: string;
          id: string;
          data?: Json;
          rev?: number;
          deleted?: boolean;
          created_at?: string;
          updated_at?: string;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          data?: Json;
        };
        Relationships: [];
      };
      task_scores: {
        Row: {
          workspace_id: string;
          app_key: string;
          task_id: string;
          score: number;
          comment: string;
          scored_by: string | null;
          scored_by_name: string;
          scored_at: string;
          updated_at: string;
        };
        Insert: {
          workspace_id: string;
          app_key: string;
          task_id: string;
          score: number;
          comment?: string;
          scored_by?: string | null;
          scored_by_name?: string;
          scored_at?: string;
          updated_at?: string;
        };
        Update: {
          score?: number;
          comment?: string;
          scored_by?: string | null;
          scored_by_name?: string;
          scored_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          id: number;
          workspace_id: string;
          app_key: string;
          at: string;
          actor_id: string | null;
          actor_email: string | null;
          actor_name: string | null;
          action: string;
          module: string | null;
          target_id: string | null;
          label: string | null;
          before: Json | null;
          after: Json | null;
        };
        Insert: {
          workspace_id: string;
          app_key: string;
          at?: string;
          actor_email?: string | null;
          actor_name?: string | null;
          action: string;
          module?: string | null;
          target_id?: string | null;
          label?: string | null;
          before?: Json | null;
          after?: Json | null;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      client_errors: {
        Row: {
          id: number;
          workspace_id: string;
          app_key: string;
          at: string;
          actor_id: string | null;
          actor_email: string | null;
          kind: 'error' | 'unhandledrejection' | 'manual';
          message: string;
          stack: string | null;
          url: string | null;
          user_agent: string | null;
          context: Json | null;
        };
        Insert: {
          workspace_id: string;
          app_key: string;
          at?: string;
          actor_email?: string | null;
          kind: 'error' | 'unhandledrejection' | 'manual';
          message: string;
          stack?: string | null;
          url?: string | null;
          user_agent?: string | null;
          context?: Json | null;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      record_upsert: {
        Args: { p_workspace: string; p_app: string; p_module: string; p_record: Json };
        Returns: Json;
      };
      record_delete: {
        Args: { p_workspace: string; p_app: string; p_module: string; p_id: string };
        Returns: Json;
      };
      records_import: {
        Args: { p_workspace: string; p_app: string; p_module: string; p_rows: Json };
        Returns: number;
      };
      records_purge_demo: {
        Args: { p_workspace: string; p_app: string };
        Returns: number;
      };
      records_reset: {
        Args: { p_workspace: string; p_app: string };
        Returns: number;
      };
      settings_patch: {
        Args: { p_workspace: string; p_app: string; p_set: Json; p_unset: string[] };
        Returns: Json;
      };
      secrets_patch: {
        Args: { p_workspace: string; p_app: string; p_set: Json; p_unset: string[] };
        Returns: Json;
      };
      /** Branding only, readable by anon — see 20261105000000_public_brand.sql. */
      public_brand: {
        Args: { p_slug: string; p_app_key?: string };
        Returns: Json;
      };
    };
    Enums: {
      member_role: MemberRole;
    };
    CompositeTypes: Record<string, never>;
  };
};

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];

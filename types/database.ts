/**
 * NagarSaathi — Supabase Database TypeScript Definitions
 *
 * Generated and aligned to PostgreSQL schema in architecture.md §2–§3
 * and migrations in supabase/migrations/*.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          name: string;
          email: string;
          role: Database["public"]["Enums"]["user_role"];
          status: Database["public"]["Enums"]["account_status"];
          must_change_password: boolean;
          suspended_at: string | null;
          suspended_by: string | null;
          first_login_at: string | null;
          confirmed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          name: string;
          email: string;
          role?: Database["public"]["Enums"]["user_role"];
          status?: Database["public"]["Enums"]["account_status"];
          must_change_password?: boolean;
          suspended_at?: string | null;
          suspended_by?: string | null;
          first_login_at?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string;
          role?: Database["public"]["Enums"]["user_role"];
          status?: Database["public"]["Enums"]["account_status"];
          must_change_password?: boolean;
          suspended_at?: string | null;
          suspended_by?: string | null;
          first_login_at?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "users_suspended_by_fkey";
            columns: ["suspended_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      categories: {
        Row: {
          id: string;
          name: string;
          description: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string;
        };
        Relationships: [];
      };
      zones: {
        Row: {
          name: string;
        };
        Insert: {
          name: string;
        };
        Update: {
          name?: string;
        };
        Relationships: [];
      };
      contractor_profiles: {
        Row: {
          id: string;
          business_name: string;
          license_number: string;
          trade_category_id: string;
          preferred_zones: string[];
          status: Database["public"]["Enums"]["profile_status"];
          rejection_reason: string | null;
          approved_by: string | null;
          approved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          business_name: string;
          license_number: string;
          trade_category_id: string;
          preferred_zones: string[];
          status?: Database["public"]["Enums"]["profile_status"];
          rejection_reason?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_name?: string;
          license_number?: string;
          trade_category_id?: string;
          preferred_zones?: string[];
          status?: Database["public"]["Enums"]["profile_status"];
          rejection_reason?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contractor_profiles_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contractor_profiles_id_fkey";
            columns: ["id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contractor_profiles_trade_category_id_fkey";
            columns: ["trade_category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          }
        ];
      };
      grievances: {
        Row: {
          id: string;
          citizen_id: string;
          category_id: string;
          zone: string;
          description: string;
          photos_url: string[];
          status: Database["public"]["Enums"]["grievance_status"];
          priority: Database["public"]["Enums"]["priority_level"] | null;
          assigned_contractor_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          citizen_id: string;
          category_id: string;
          zone: string;
          description: string;
          photos_url?: string[];
          status?: Database["public"]["Enums"]["grievance_status"];
          priority?: Database["public"]["Enums"]["priority_level"] | null;
          assigned_contractor_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          citizen_id?: string;
          category_id?: string;
          zone?: string;
          description?: string;
          photos_url?: string[];
          status?: Database["public"]["Enums"]["grievance_status"];
          priority?: Database["public"]["Enums"]["priority_level"] | null;
          assigned_contractor_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "grievances_assigned_contractor_id_fkey";
            columns: ["assigned_contractor_id"];
            isOneToOne: false;
            referencedRelation: "contractor_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "grievances_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "grievances_citizen_id_fkey";
            columns: ["citizen_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "grievances_zone_fkey";
            columns: ["zone"];
            isOneToOne: false;
            referencedRelation: "zones";
            referencedColumns: ["name"];
          }
        ];
      };
      contractor_bids: {
        Row: {
          id: string;
          contractor_id: string;
          grievance_id: string;
          bid_notes: string;
          status: Database["public"]["Enums"]["bid_status"];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          contractor_id: string;
          grievance_id: string;
          bid_notes: string;
          status?: Database["public"]["Enums"]["bid_status"];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          contractor_id?: string;
          grievance_id?: string;
          bid_notes?: string;
          status?: Database["public"]["Enums"]["bid_status"];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contractor_bids_contractor_id_fkey";
            columns: ["contractor_id"];
            isOneToOne: false;
            referencedRelation: "contractor_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contractor_bids_grievance_id_fkey";
            columns: ["grievance_id"];
            isOneToOne: false;
            referencedRelation: "grievances";
            referencedColumns: ["id"];
          }
        ];
      };
      status_history: {
        Row: {
          id: string;
          grievance_id: string;
          status: Database["public"]["Enums"]["grievance_status"];
          updated_by: string;
          notes: string;
          timestamp: string;
        };
        Insert: {
          id?: string;
          grievance_id: string;
          status: Database["public"]["Enums"]["grievance_status"];
          updated_by: string;
          notes?: string;
          timestamp?: string;
        };
        Update: {
          id?: string;
          grievance_id?: string;
          status?: Database["public"]["Enums"]["grievance_status"];
          updated_by?: string;
          notes?: string;
          timestamp?: string;
        };
        Relationships: [
          {
            foreignKeyName: "status_history_grievance_id_fkey";
            columns: ["grievance_id"];
            isOneToOne: false;
            referencedRelation: "grievances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "status_history_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      login_attempts: {
        Row: {
          id: number;
          email: string;
          ip: string;
          attempted_at: string;
          success: boolean;
        };
        Insert: {
          id?: never;
          email: string;
          ip: string;
          attempted_at?: string;
          success?: boolean;
        };
        Update: {
          id?: never;
          email?: string;
          ip?: string;
          attempted_at?: string;
          success?: boolean;
        };
        Relationships: [];
      };
      grievance_upload_reservations: {
        Row: {
          id: string;
          citizen_id: string;
          created_at: string;
          expires_at: string;
          consumed_at: string | null;
        };
        Insert: {
          id?: string;
          citizen_id: string;
          created_at?: string;
          expires_at?: string;
          consumed_at?: string | null;
        };
        Update: {
          id?: string;
          citizen_id?: string;
          created_at?: string;
          expires_at?: string;
          consumed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "grievance_upload_reservations_citizen_id_fkey";
            columns: ["citizen_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      grievance_evidence: {
        Row: {
          id: string;
          grievance_id: string;
          evidence_type: Database["public"]["Enums"]["evidence_type"];
          storage_bucket: string;
          file_path: string;
          uploader_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          grievance_id: string;
          evidence_type: Database["public"]["Enums"]["evidence_type"];
          storage_bucket: string;
          file_path: string;
          uploader_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          grievance_id?: string;
          evidence_type?: Database["public"]["Enums"]["evidence_type"];
          storage_bucket?: string;
          file_path?: string;
          uploader_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "grievance_evidence_grievance_id_fkey";
            columns: ["grievance_id"];
            isOneToOne: false;
            referencedRelation: "grievances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "grievance_evidence_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      staff_zone_assignments: {
        Row: {
          user_id: string;
          zone: string;
          assigned_by: string | null;
          assigned_at: string;
        };
        Insert: {
          user_id: string;
          zone: string;
          assigned_by?: string | null;
          assigned_at?: string;
        };
        Update: {
          user_id?: string;
          zone?: string;
          assigned_by?: string | null;
          assigned_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_zone_assignments_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "staff_zone_assignments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "staff_zone_assignments_zone_fkey";
            columns: ["zone"];
            isOneToOne: false;
            referencedRelation: "zones";
            referencedColumns: ["name"];
          }
        ];
      };
      account_management_audit: {
        Row: {
          id: string;
          actor_id: string | null;
          target_user_id: string | null;
          action: Database["public"]["Enums"]["account_audit_action"];
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id?: string | null;
          target_user_id?: string | null;
          action: Database["public"]["Enums"]["account_audit_action"];
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_id?: string | null;
          target_user_id?: string | null;
          action?: Database["public"]["Enums"]["account_audit_action"];
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "account_management_audit_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "account_management_audit_target_user_id_fkey";
            columns: ["target_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
    };
    Views: {
      v_grievance_metrics: {
        Row: {
          filed_count: number | null;
          triaged_count: number | null;
          assigned_count: number | null;
          in_progress_count: number | null;
          resolved_count: number | null;
          avg_resolution_interval: unknown | null;
          overdue_count: number | null;
        };
        Relationships: [];
      };
      v_grievances_detail: {
        Row: {
          id: string;
          citizen_id: string;
          category_id: string;
          zone: string;
          description: string;
          photos_url: string[];
          status: Database["public"]["Enums"]["grievance_status"];
          priority: Database["public"]["Enums"]["priority_level"] | null;
          assigned_contractor_id: string | null;
          created_at: string;
          updated_at: string;
          before_photos_url: string[];
          after_photos_url: string[];
          closing_notes: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      cleanup_expired_upload_reservations: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      current_user_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Enums"]["user_role"] | null;
      };
      award_bid: {
        Args: {
          p_bid_id: string;
        };
        Returns: Json;
      };
      get_assigned_contractor_name: {
        Args: {
          p_grievance_id: string;
        };
        Returns: string | null;
      };
      admin_get_metrics: {
        Args: Record<PropertyKey, never>;
        Returns: {
          filed_count: number | null;
          triaged_count: number | null;
          assigned_count: number | null;
          in_progress_count: number | null;
          resolved_count: number | null;
          avg_resolution_interval: unknown | null;
          overdue_count: number | null;
        }[];
      };
    };
    Enums: {
      user_role: "citizen" | "staff" | "contractor" | "admin";
      account_status: "active" | "pending_first_login" | "suspended";
      account_audit_action:
        | "officer_provisioned"
        | "admin_provisioned"
        | "account_suspended"
        | "account_reactivated"
        | "temporary_password_generated"
        | "temporary_password_reset"
        | "first_login_completed"
        | "zone_assigned"
        | "zone_removed"
        | "profile_updated";
      grievance_status: "filed" | "triaged" | "assigned" | "in_progress" | "resolved";
      priority_level: "low" | "medium" | "high" | "critical";
      profile_status: "pending" | "approved" | "rejected";
      bid_status: "submitted" | "awarded" | "rejected";
      evidence_type: "intake" | "fix_before" | "fix_after";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type Enums<T extends keyof Database["public"]["Enums"]> =
  Database["public"]["Enums"][T];

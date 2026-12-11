
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "app_settings": {
                  Row: {
                    "created_at": string,"key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"key": string,"updated_at"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"calendar_feeds": {
                  Row: {
                    "created_at": string,"id": string,"last_used_at": string | null,"revoked_at": string | null,"token_hash": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"last_used_at"?: string | null,"revoked_at"?: string | null,"token_hash": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"last_used_at"?: string | null,"revoked_at"?: string | null,"token_hash"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_feeds_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"completions": {
                  Row: {
                    "created_at": string,"done_at": string,"event_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"done_at"?: string,"event_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"done_at"?: string,"event_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "completions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "completions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"digests": {
                  Row: {
                    "created_at": string,"deadlines": number,"local_date": string,"notification_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deadlines"?: number,"local_date": string,"notification_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"deadlines"?: number,"local_date"?: string,"notification_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "digests_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "digests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_assignments": {
                  Row: {
                    "created_at": string,"event_id": string,"note": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"note"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"note"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_assignments_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_assignments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_update_reactions": {
                  Row: {
                    "created_at": string,"event_id": string,"group_id": string,"reaction": string,"update_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"group_id": string,"reaction": string,"update_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"group_id"?: string,"reaction"?: string,"update_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_update_reactions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_reactions_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_reactions_update_id_fkey"
      columns: ["update_id"]
isOneToOne: false
      referencedRelation: "event_updates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_update_replies": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"edited_at": string | null,"event_id": string,"group_id": string,"id": string,"update_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"edited_at"?: string | null,"event_id": string,"group_id": string,"id"?: string,"update_id": string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"edited_at"?: string | null,"event_id"?: string,"group_id"?: string,"id"?: string,"update_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_update_replies_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_replies_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_replies_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_replies_update_id_fkey"
      columns: ["update_id"]
isOneToOne: false
      referencedRelation: "event_updates"
      referencedColumns: ["id"]
    }
                  ]
                },"event_update_reply_reactions": {
                  Row: {
                    "created_at": string,"event_id": string,"group_id": string,"reaction": string,"reply_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"group_id": string,"reaction": string,"reply_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"group_id"?: string,"reaction"?: string,"reply_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_update_reply_reactions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_reply_reactions_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_reply_reactions_reply_id_fkey"
      columns: ["reply_id"]
isOneToOne: false
      referencedRelation: "event_update_replies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_update_reply_reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_updates": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"edited_at": string | null,"event_id": string,"group_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"edited_at"?: string | null,"event_id": string,"group_id": string,"id"?: string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"edited_at"?: string | null,"event_id"?: string,"group_id"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_updates_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_updates_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_updates_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "category": string | null,"created_at": string,"created_by": string | null,"deadline_at": string,"description": string,"group_id": string,"ics_sequence": number,"id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"deadline_at": string,"description"?: string,"group_id": string,"ics_sequence"?: number,"id"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"deadline_at"?: string,"description"?: string,"group_id"?: string,"ics_sequence"?: number,"id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"google_calendar_links": {
                  Row: {
                    "app_url": string,"calendar_id": string | null,"created_at": string,"google_email": string,"last_error": string | null,"last_synced_at": string | null,"refresh_token_encrypted": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_url": string,"calendar_id"?: string | null,"created_at"?: string,"google_email": string,"last_error"?: string | null,"last_synced_at"?: string | null,"refresh_token_encrypted": string,"status"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "app_url"?: string,"calendar_id"?: string | null,"created_at"?: string,"google_email"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"refresh_token_encrypted"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "google_calendar_links_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "created_at": string,"description": string,"id": string,"name": string,"owner_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"id"?: string,"name": string,"owner_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "groups_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"invites": {
                  Row: {
                    "created_at": string,"created_by": string | null,"expires_at": string,"group_id": string,"id": string,"max_uses": number | null,"revoked": boolean,"token_hash": string,"uses": number,"invite_status": string | null
                  }
                  ComputedFields: "invite_status"
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at": string,"group_id": string,"id"?: string,"max_uses"?: number | null,"revoked"?: boolean,"token_hash": string,"uses"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"group_id"?: string,"id"?: string,"max_uses"?: number | null,"revoked"?: boolean,"token_hash"?: string,"uses"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invites_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invites_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"group_id": string,"joined_at": string,"role": Database["public"]['Enums']["membership_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"joined_at"?: string,"role"?: Database["public"]['Enums']["membership_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"joined_at"?: string,"role"?: Database["public"]['Enums']["membership_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_channels": {
                  Row: {
                    "auth": string,"created_at": string,"device_label": string,"enabled": boolean,"endpoint": string,"id": string,"p256dh": string,"type": Database["public"]['Enums']["notification_channel_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"device_label"?: string,"enabled"?: boolean,"endpoint": string,"id"?: string,"p256dh": string,"type"?: Database["public"]['Enums']["notification_channel_type"],"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"device_label"?: string,"enabled"?: boolean,"endpoint"?: string,"id"?: string,"p256dh"?: string,"type"?: Database["public"]['Enums']["notification_channel_type"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_channels_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string,"created_at": string,"event_id": string | null,"id": string,"kind": string,"link": string | null,"push_attempts": number,"push_status": string | null,"read_at": string | null,"reminder_id": string | null,"title": string,"update_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"event_id"?: string | null,"id"?: string,"kind": string,"link"?: string | null,"push_attempts"?: number,"push_status"?: string | null,"read_at"?: string | null,"reminder_id"?: string | null,"title": string,"update_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"event_id"?: string | null,"id"?: string,"kind"?: string,"link"?: string | null,"push_attempts"?: number,"push_status"?: string | null,"read_at"?: string | null,"reminder_id"?: string | null,"title"?: string,"update_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_reminder_id_fkey"
      columns: ["reminder_id"]
isOneToOne: true
      referencedRelation: "reminders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_update_id_fkey"
      columns: ["update_id"]
isOneToOne: false
      referencedRelation: "event_updates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"nudges": {
                  Row: {
                    "created_at": string,"event_id": string,"from_user": string | null,"id": string,"to_user": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"from_user"?: string | null,"id"?: string,"to_user": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"from_user"?: string | null,"id"?: string,"to_user"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "nudges_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "nudges_from_user_fkey"
      columns: ["from_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "nudges_to_user_fkey"
      columns: ["to_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_key": string | null,"avatar_url": string | null,"created_at": string,"digest_day": number,"digest_enabled": boolean,"digest_hour": number,"display_name": string,"email": string | null,"id": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_key"?: string | null,"avatar_url"?: string | null,"created_at"?: string,"digest_day"?: number,"digest_enabled"?: boolean,"digest_hour"?: number,"display_name"?: string,"email"?: string | null,"id": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_key"?: string | null,"avatar_url"?: string | null,"created_at"?: string,"digest_day"?: number,"digest_enabled"?: boolean,"digest_hour"?: number,"display_name"?: string,"email"?: string | null,"id"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rate_limits": {
                  Row: {
                    "count": number,"created_at": string,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"created_at"?: string,"key": string,"window_start": string
                  }
                  Update: {
                    "count"?: number,"created_at"?: string,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reminder_log": {
                  Row: {
                    "attempt": number,"detail": string | null,"event_id": string | null,"id": string,"logged_at": string,"rule_id": string,"send_at": string,"sent": number,"skipped": number,"stage": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt"?: number,"detail"?: string | null,"event_id"?: string | null,"id"?: string,"logged_at"?: string,"rule_id": string,"send_at": string,"sent"?: number,"skipped"?: number,"stage": string
                  }
                  Update: {
                    "attempt"?: number,"detail"?: string | null,"event_id"?: string | null,"id"?: string,"logged_at"?: string,"rule_id"?: string,"send_at"?: string,"sent"?: number,"skipped"?: number,"stage"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reminder_rules": {
                  Row: {
                    "created_at": string,"escalation_level": number,"event_id": string,"id": string,"offset_minutes": number,"scheduled_send_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"escalation_level"?: number,"event_id": string,"id"?: string,"offset_minutes": number,"scheduled_send_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"escalation_level"?: number,"event_id"?: string,"id"?: string,"offset_minutes"?: number,"scheduled_send_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_rules_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"reminders": {
                  Row: {
                    "attempt_count": number,"channel": Database["public"]['Enums']["reminder_channel"],"created_at": string,"event_id": string,"id": string,"last_error": string | null,"rule_id": string,"send_at": string,"sent_at": string | null,"snoozed_until": string | null,"status": Database["public"]['Enums']["reminder_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_count"?: number,"channel": Database["public"]['Enums']["reminder_channel"],"created_at"?: string,"event_id": string,"id"?: string,"last_error"?: string | null,"rule_id": string,"send_at": string,"sent_at"?: string | null,"snoozed_until"?: string | null,"status"?: Database["public"]['Enums']["reminder_status"],"user_id": string
                  }
                  Update: {
                    "attempt_count"?: number,"channel"?: Database["public"]['Enums']["reminder_channel"],"created_at"?: string,"event_id"?: string,"id"?: string,"last_error"?: string | null,"rule_id"?: string,"send_at"?: string,"sent_at"?: string | null,"snoozed_until"?: string | null,"status"?: Database["public"]['Enums']["reminder_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminders_rule_id_fkey"
      columns: ["rule_id"]
isOneToOne: false
      referencedRelation: "reminder_rules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminders_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"snoozes": {
                  Row: {
                    "created_at": string,"delivered_at": string | null,"event_id": string,"until": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"delivered_at"?: string | null,"event_id": string,"until": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"delivered_at"?: string | null,"event_id"?: string,"until"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "snoozes_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "snoozes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "allow_monitoring_report":
{ Args: { "p_client_key": string }; Returns: boolean
                           },
"calendar_feed_events":
{ Args: { "p_user_id": string }; Returns: {
              "deadline_at": string,"description": string,"done": boolean,"event_id": string,"group_id": string,"group_name": string,"ics_sequence": number,"offsets": (number)[],"title": string,"updated_at": string
            }[]
                           },
"can_delete_event_message":
{ Args: { "p_author_id": string,"p_group_id": string }; Returns: boolean
                           },
"can_manage_event":
{ Args: { "p_event_id": string }; Returns: boolean
                           },
"claim_notification_push":
{ Args: { "p_notification_id": string }; Returns: {
              "auth": string,"body": string,"channel_id": string,"endpoint": string,"link": string,"p256dh": string,"title": string
            }[]
                           },
"claim_push_targets":
{ Args: { "p_rule_id": string,"p_send_at": string }; Returns: {
              "auth": string,"body": string,"channel_id": string,"endpoint": string,"link": string,"p256dh": string,"reminder_id": string,"title": string,"urgent": boolean
            }[]
                           },
"create_calendar_feed":
{ Args: { "p_token_hash": string }; Returns: string
                           },
"create_event":
{ Args: { "p_category"?: string,"p_deadline_at": string,"p_description": string,"p_escalate"?: boolean,"p_group_id": string,"p_offsets": (number)[],"p_title": string }; Returns: string
                           },
"create_group":
{ Args: { "p_description"?: string,"p_name": string }; Returns: {
              "group_id": string,"status": string
            }[]
                           },
"create_invite":
{ Args: { "p_expires_in_hours": number,"p_group_id": string,"p_max_uses"?: number,"p_token_hash": string }; Returns: {
              "invite_id": string,"status": string
            }[]
                           },
"delete_event_update":
{ Args: { "p_update_id": string }; Returns: string
                           },
"delete_event_update_reply":
{ Args: { "p_reply_id": string }; Returns: string
                           },
"delete_group":
{ Args: { "p_confirm_name": string,"p_group_id": string }; Returns: {
              "status": string
            }[]
                           },
"delete_my_account":
{ Args: { "p_confirm": string }; Returns: {
              "status": string
            }[]
                           },
"deliver_digest":
{ Args: { "p_local_date": string,"p_user_id": string }; Returns: {
              "deadlines": number,"notification_id": string,"status": string
            }[]
                           },
"deliver_reminder_slot":
{ Args: { "p_event_id": string,"p_rule_id": string,"p_send_at": string }; Returns: {
              "delivered": number,"skipped": number,"status": string
            }[]
                           },
"deliver_reminder_slot_logged":
{ Args: { "p_attempt": number,"p_event_id": string,"p_rule_id": string,"p_send_at": string }; Returns: {
              "delivered": number,"skipped": number,"status": string
            }[]
                           },
"deliver_snoozed_reminder":
{ Args: { "p_event_id": string,"p_until": string,"p_user_id": string }; Returns: {
              "notification_id": string,"status": string
            }[]
                           },
"desired_reminder_rules":
{ Args: { "p_escalate": boolean,"p_offsets": (number)[] }; Returns: {
              "level": number,"offset_minutes": number
            }[]
                           },
"due_digest_users":
{ Args: { "p_now": string }; Returns: {
              "local_date": string,"user_id": string
            }[]
                           },
"due_reminder_slots":
{ Args: { "p_event_id": string,"p_horizon_seconds": number }; Returns: {
              "event_id": string,"rule_id": string,"send_at": string
            }[]
                           },
"edit_event_update":
{ Args: { "p_body": string,"p_update_id": string }; Returns: string
                           },
"edit_event_update_reply":
{ Args: { "p_body": string,"p_reply_id": string }; Returns: string
                           },
"ensure_group_admin":
{ Args: { "p_group_id": string }; Returns: undefined
                           },
"escalation_note":
{ Args: { "p_level": number }; Returns: string
                           },
"escalation_schedule":
{ Args: Record<PropertyKey, never>; Returns: {
              "level": number,"offset_minutes": number
            }[]
                           },
"event_group_id":
{ Args: { "p_event_id": string }; Returns: string
                           },
"event_is_open":
{ Args: { "p_event_id": string }; Returns: boolean
                           },
"fail_reminder_slot":
{ Args: { "p_error": string,"p_rule_id": string,"p_send_at": string }; Returns: number
                           },
"fail_reminder_slot_logged":
{ Args: { "p_attempts": number,"p_error": string,"p_event_id": string,"p_rule_id": string,"p_send_at": string }; Returns: number
                           },
"fan_out_event_update":
{ Args: { "p_update_id": string }; Returns: {
              "notification_id": string
            }[]
                           },
"get_invite_preview":
{ Args: { "p_token_hash": string }; Returns: {
              "already_member": boolean,"group_id": string,"group_name": string,"member_count": number,"status": string
            }[]
                           },
"google_calendar_users_in_group":
{ Args: { "p_group_id": string }; Returns: string[]
                           },
"group_id_from_topic":
{ Args: { "p_topic": string }; Returns: string
                           },
"hand_over_admin_and_leave":
{ Args: { "p_group_id": string,"p_new_admin_id": string }; Returns: {
              "status": string
            }[]
                           },
"hook_before_user_created":
{ Args: { "event": Json }; Returns: Json
                           },
"invite_status":
{ Args: { "p_invite": Omit<Database["public"]['Tables']["invites"]['Row'], Database["public"]['Tables']["invites"]['ComputedFields']> }; Returns: string
                           },
"is_group_admin":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"is_group_member":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"is_group_owner":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"is_valid_timezone":
{ Args: { "tz": string }; Returns: boolean
                           },
"join_group_with_invite":
{ Args: { "p_token_hash": string }; Returns: {
              "group_id": string,"status": string
            }[]
                           },
"leave_group":
{ Args: { "p_group_id": string }; Returns: {
              "status": string
            }[]
                           },
"log_reminder_push":
{ Args: { "p_attempt": number,"p_detail": string,"p_event_id": string,"p_no_device": number,"p_rule_id": string,"p_send_at": string,"p_sent": number }; Returns: undefined
                           },
"mark_reminder_slots_scheduled":
{ Args: { "p_rule_ids": (string)[],"p_send_ats": (string)[] }; Returns: number
                           },
"my_digest_settings":
{ Args: Record<PropertyKey, never>; Returns: {
              "digest_day": number,"digest_enabled": boolean,"digest_hour": number,"timezone": string
            }[]
                           },
"open_calendar_feed":
{ Args: { "p_client_key": string,"p_token_hash": string }; Returns: {
              "status": string,"user_id": string
            }[]
                           },
"post_event_update":
{ Args: { "p_body": string,"p_event_id": string }; Returns: {
              "status": string,"update_id": string
            }[]
                           },
"prune_reminder_log":
{ Args: { "p_keep_days": number }; Returns: number
                           },
"purge_ended_event_updates":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_ended_events":
{ Args: Record<PropertyKey, never>; Returns: {
              "user_id": string
            }[]
                           },
"rate_limit_check":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"record_notification_push":
{ Args: { "p_dead_channels": (string)[],"p_notification_id": string,"p_outcome": string }; Returns: undefined
                           },
"record_push_results":
{ Args: { "p_dead_channels": (string)[],"p_no_device": (string)[],"p_sent": (string)[] }; Returns: undefined
                           },
"reminder_offset_label":
{ Args: { "p_minutes": number }; Returns: string
                           },
"reply_to_event_update":
{ Args: { "p_body": string,"p_update_id": string }; Returns: {
              "reply_id": string,"status": string
            }[]
                           },
"revoke_calendar_feed":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"save_push_subscription":
{ Args: { "p_auth": string,"p_device_label": string,"p_endpoint": string,"p_old_endpoint"?: string,"p_p256dh": string,"p_turn_on"?: boolean }; Returns: string
                           },
"send_nudge":
{ Args: { "p_event_id": string,"p_to_user": string }; Returns: string
                           },
"set_event_update_reaction":
{ Args: { "p_reaction": string,"p_update_id": string }; Returns: string
                           },
"set_event_update_reply_reaction":
{ Args: { "p_reaction": string,"p_reply_id": string }; Returns: string
                           },
"set_member_role":
{ Args: { "p_group_id": string,"p_role": Database["public"]['Enums']["membership_role"],"p_user_id": string }; Returns: string
                           },
"shares_group_with":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"snooze_event":
{ Args: { "p_event_id": string,"p_until": string }; Returns: string
                           },
"time_left_label":
{ Args: { "p_minutes": number }; Returns: string
                           },
"transfer_ownership_and_leave":
{ Args: { "p_group_id": string,"p_new_owner_id": string }; Returns: {
              "status": string
            }[]
                           },
"update_event":
{ Args: { "p_category"?: string,"p_deadline_at": string,"p_description": string,"p_escalate"?: boolean,"p_event_id": string,"p_offsets": (number)[],"p_title": string }; Returns: boolean
                           },
"write_reminder_log":
{ Args: { "p_attempt": number,"p_detail": string,"p_event_id": string,"p_rule_id": string,"p_send_at": string,"p_sent": number,"p_skipped": number,"p_stage": string }; Returns: undefined
                           }
          }
          Enums: {
            "membership_role": "owner"|"admin"|"member","notification_channel_type": "push","reminder_channel": "push"|"in_app","reminder_status": "pending"|"sent"|"failed"|"skipped"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "membership_role": ["owner", "admin", "member"],"notification_channel_type": ["push"],"reminder_channel": ["push", "in_app"],"reminder_status": ["pending", "sent", "failed", "skipped"]
          }
        }
} as const

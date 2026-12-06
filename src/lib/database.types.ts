
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "appointment_events": {
                  Row: {
                    "actor_id": string | null,"actor_type": Database["public"]['Enums']["actor_type"],"appointment_id": string,"clinic_id": string,"created_at": string,"details": NonNullable<Json>,"event_type": string,"id": number,"new_status": Database["public"]['Enums']["appointment_status"] | null,"old_status": Database["public"]['Enums']["appointment_status"] | null
                  }
                  Insert: {
                    "actor_id"?: string | null,"actor_type": Database["public"]['Enums']["actor_type"],"appointment_id": string,"clinic_id": string,"created_at"?: string,"details"?: NonNullable<Json>,"event_type": string,"id"?: never,"new_status"?: Database["public"]['Enums']["appointment_status"] | null,"old_status"?: Database["public"]['Enums']["appointment_status"] | null
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_type"?: Database["public"]['Enums']["actor_type"],"appointment_id"?: string,"clinic_id"?: string,"created_at"?: string,"details"?: NonNullable<Json>,"event_type"?: string,"id"?: never,"new_status"?: Database["public"]['Enums']["appointment_status"] | null,"old_status"?: Database["public"]['Enums']["appointment_status"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_events_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointment_events_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointment_events_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"appointment_reminders": {
                  Row: {
                    "appointment_id": string,"clinic_id": string,"created_at": string,"due_at": string,"error": string | null,"hours_before": number,"id": string,"message_id": string | null,"sent_at": string | null,"status": Database["public"]['Enums']["reminder_status"]
                  }
                  Insert: {
                    "appointment_id": string,"clinic_id": string,"created_at"?: string,"due_at": string,"error"?: string | null,"hours_before": number,"id"?: string,"message_id"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["reminder_status"]
                  }
                  Update: {
                    "appointment_id"?: string,"clinic_id"?: string,"created_at"?: string,"due_at"?: string,"error"?: string | null,"hours_before"?: number,"id"?: string,"message_id"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["reminder_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_reminders_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointment_reminders_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointment_reminders_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    },{
      foreignKeyName: "appointment_reminders_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "whatsapp_messages"
      referencedColumns: ["id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "cancellation_reason": string | null,"cancelled_at": string | null,"clinic_id": string,"confirmed_at": string | null,"created_at": string,"created_by": string | null,"doctor_id": string,"ends_at": string,"id": string,"notes": string | null,"patient_id": string,"source": Database["public"]['Enums']["appointment_source"],"starts_at": string,"status": Database["public"]['Enums']["appointment_status"],"updated_at": string
                  }
                  Insert: {
                    "cancellation_reason"?: string | null,"cancelled_at"?: string | null,"clinic_id": string,"confirmed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"doctor_id": string,"ends_at": string,"id"?: string,"notes"?: string | null,"patient_id": string,"source"?: Database["public"]['Enums']["appointment_source"],"starts_at": string,"status"?: Database["public"]['Enums']["appointment_status"],"updated_at"?: string
                  }
                  Update: {
                    "cancellation_reason"?: string | null,"cancelled_at"?: string | null,"clinic_id"?: string,"confirmed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"doctor_id"?: string,"ends_at"?: string,"id"?: string,"notes"?: string | null,"patient_id"?: string,"source"?: Database["public"]['Enums']["appointment_source"],"starts_at"?: string,"status"?: Database["public"]['Enums']["appointment_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    },{
      foreignKeyName: "appointments_doctor_id_clinic_id_fkey"
      columns: ["doctor_id","clinic_id"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "appointments_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"clinic_business_hours": {
                  Row: {
                    "clinic_id": string,"closes_at": string,"id": string,"is_closed": boolean,"opens_at": string,"weekday": number
                  }
                  Insert: {
                    "clinic_id": string,"closes_at": string,"id"?: string,"is_closed"?: boolean,"opens_at": string,"weekday": number
                  }
                  Update: {
                    "clinic_id"?: string,"closes_at"?: string,"id"?: string,"is_closed"?: boolean,"opens_at"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinic_business_hours_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinic_business_hours_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"clinic_members": {
                  Row: {
                    "clinic_id": string,"created_at": string,"id": string,"is_active": boolean,"role": Database["public"]['Enums']["member_role"],"updated_at": string,"user_id": string
                  }
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinic_members_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinic_members_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"clinic_settings": {
                  Row: {
                    "clinic_id": string,"default_appointment_minutes": number,"escalation_note": string | null,"max_reschedule_options": number,"min_booking_lead_minutes": number,"reminder_hours_before": (number)[],"reminder_window_minutes": number,"reminders_enabled": boolean,"reschedule_lookahead_days": number,"slot_step_minutes": number,"updated_at": string,"whatsapp_language": string
                  }
                  Insert: {
                    "clinic_id": string,"default_appointment_minutes"?: number,"escalation_note"?: string | null,"max_reschedule_options"?: number,"min_booking_lead_minutes"?: number,"reminder_hours_before"?: (number)[],"reminder_window_minutes"?: number,"reminders_enabled"?: boolean,"reschedule_lookahead_days"?: number,"slot_step_minutes"?: number,"updated_at"?: string,"whatsapp_language"?: string
                  }
                  Update: {
                    "clinic_id"?: string,"default_appointment_minutes"?: number,"escalation_note"?: string | null,"max_reschedule_options"?: number,"min_booking_lead_minutes"?: number,"reminder_hours_before"?: (number)[],"reminder_window_minutes"?: number,"reminders_enabled"?: boolean,"reschedule_lookahead_days"?: number,"slot_step_minutes"?: number,"updated_at"?: string,"whatsapp_language"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinic_settings_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: true
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinic_settings_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: true
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"clinic_whatsapp_configs": {
                  Row: {
                    "clinic_id": string,"display_phone_number": string | null,"is_active": boolean,"last_verified_at": string | null,"phone_number_id": string | null,"provider": Database["public"]['Enums']["whatsapp_provider"],"reminder_template_language": string,"reminder_template_name": string | null,"updated_at": string,"waba_id": string | null
                  }
                  Insert: {
                    "clinic_id": string,"display_phone_number"?: string | null,"is_active"?: boolean,"last_verified_at"?: string | null,"phone_number_id"?: string | null,"provider"?: Database["public"]['Enums']["whatsapp_provider"],"reminder_template_language"?: string,"reminder_template_name"?: string | null,"updated_at"?: string,"waba_id"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"display_phone_number"?: string | null,"is_active"?: boolean,"last_verified_at"?: string | null,"phone_number_id"?: string | null,"provider"?: Database["public"]['Enums']["whatsapp_provider"],"reminder_template_language"?: string,"reminder_template_name"?: string | null,"updated_at"?: string,"waba_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinic_whatsapp_configs_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: true
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinic_whatsapp_configs_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: true
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"clinic_whatsapp_secrets": {
                  Row: {
                    "access_token": string,"clinic_id": string,"updated_at": string
                  }
                  Insert: {
                    "access_token": string,"clinic_id": string,"updated_at"?: string
                  }
                  Update: {
                    "access_token"?: string,"clinic_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinic_whatsapp_secrets_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: true
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinic_whatsapp_secrets_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: true
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"clinics": {
                  Row: {
                    "address": string | null,"created_at": string,"default_locale": string,"id": string,"is_demo": boolean,"name": string,"name_ar": string | null,"phone": string | null,"plan_code": string,"slug": string,"subscription_status": Database["public"]['Enums']["subscription_status"],"timezone": string,"trial_ends_at": string,"updated_at": string
                  }
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"default_locale"?: string,"id"?: string,"is_demo"?: boolean,"name": string,"name_ar"?: string | null,"phone"?: string | null,"plan_code"?: string,"slug": string,"subscription_status"?: Database["public"]['Enums']["subscription_status"],"timezone"?: string,"trial_ends_at"?: string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"default_locale"?: string,"id"?: string,"is_demo"?: boolean,"name"?: string,"name_ar"?: string | null,"phone"?: string | null,"plan_code"?: string,"slug"?: string,"subscription_status"?: Database["public"]['Enums']["subscription_status"],"timezone"?: string,"trial_ends_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinics_plan_code_fkey"
      columns: ["plan_code"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["code"]
    }
                  ]
                },"doctor_working_hours": {
                  Row: {
                    "clinic_id": string,"doctor_id": string,"ends_at": string,"id": string,"starts_at": string,"weekday": number
                  }
                  Insert: {
                    "clinic_id": string,"doctor_id": string,"ends_at": string,"id"?: string,"starts_at": string,"weekday": number
                  }
                  Update: {
                    "clinic_id"?: string,"doctor_id"?: string,"ends_at"?: string,"id"?: string,"starts_at"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "doctor_working_hours_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doctor_working_hours_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    },{
      foreignKeyName: "doctor_working_hours_doctor_id_clinic_id_fkey"
      columns: ["doctor_id","clinic_id"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"doctors": {
                  Row: {
                    "appointment_minutes": number,"clinic_id": string,"color": string,"created_at": string,"email": string | null,"full_name": string,"id": string,"is_active": boolean,"notes": string | null,"phone": string | null,"specialty": string | null,"updated_at": string
                  }
                  Insert: {
                    "appointment_minutes"?: number,"clinic_id": string,"color"?: string,"created_at"?: string,"email"?: string | null,"full_name": string,"id"?: string,"is_active"?: boolean,"notes"?: string | null,"phone"?: string | null,"specialty"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "appointment_minutes"?: number,"clinic_id"?: string,"color"?: string,"created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"is_active"?: boolean,"notes"?: string | null,"phone"?: string | null,"specialty"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "doctors_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doctors_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"patients": {
                  Row: {
                    "clinic_id": string,"created_at": string,"email": string | null,"full_name": string,"id": string,"notes": string | null,"phone": string,"preferred_language": string,"updated_at": string,"whatsapp_opt_out": boolean
                  }
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"email"?: string | null,"full_name": string,"id"?: string,"notes"?: string | null,"phone": string,"preferred_language"?: string,"updated_at"?: string,"whatsapp_opt_out"?: boolean
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"notes"?: string | null,"phone"?: string,"preferred_language"?: string,"updated_at"?: string,"whatsapp_opt_out"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "patients_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patients_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "code": string,"created_at": string,"features": NonNullable<Json>,"is_public": boolean,"max_doctors": number,"max_monthly_messages": number,"monthly_price_egp": number,"name": string,"name_ar": string
                  }
                  Insert: {
                    "code": string,"created_at"?: string,"features"?: NonNullable<Json>,"is_public"?: boolean,"max_doctors": number,"max_monthly_messages": number,"monthly_price_egp"?: number,"name": string,"name_ar": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"features"?: NonNullable<Json>,"is_public"?: boolean,"max_doctors"?: number,"max_monthly_messages"?: number,"monthly_price_egp"?: number,"name"?: string,"name_ar"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_settings": {
                  Row: {
                    "key": string,"updated_at": string,"value": string
                  }
                  Insert: {
                    "key": string,"updated_at"?: string,"value": string
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"value"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"phone": string | null,"preferred_locale": string,"updated_at": string,"user_id": string
                  }
                  Insert: {
                    "created_at"?: string,"full_name"?: string,"phone"?: string | null,"preferred_locale"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"phone"?: string | null,"preferred_locale"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"usage_counters": {
                  Row: {
                    "clinic_id": string,"count": number,"metric": string,"period_month": string,"updated_at": string
                  }
                  Insert: {
                    "clinic_id": string,"count"?: number,"metric": string,"period_month": string,"updated_at"?: string
                  }
                  Update: {
                    "clinic_id"?: string,"count"?: number,"metric"?: string,"period_month"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "usage_counters_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "usage_counters_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                },"whatsapp_conversations": {
                  Row: {
                    "appointment_id": string | null,"clinic_id": string,"context": NonNullable<Json>,"created_at": string,"escalated_at": string | null,"escalation_reason": string | null,"id": string,"last_inbound_at": string | null,"last_outbound_at": string | null,"patient_id": string | null,"phone": string,"resolved_at": string | null,"state": Database["public"]['Enums']["conversation_state"],"unread_count": number,"updated_at": string
                  }
                  Insert: {
                    "appointment_id"?: string | null,"clinic_id": string,"context"?: NonNullable<Json>,"created_at"?: string,"escalated_at"?: string | null,"escalation_reason"?: string | null,"id"?: string,"last_inbound_at"?: string | null,"last_outbound_at"?: string | null,"patient_id"?: string | null,"phone": string,"resolved_at"?: string | null,"state"?: Database["public"]['Enums']["conversation_state"],"unread_count"?: number,"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"clinic_id"?: string,"context"?: NonNullable<Json>,"created_at"?: string,"escalated_at"?: string | null,"escalation_reason"?: string | null,"id"?: string,"last_inbound_at"?: string | null,"last_outbound_at"?: string | null,"patient_id"?: string | null,"phone"?: string,"resolved_at"?: string | null,"state"?: Database["public"]['Enums']["conversation_state"],"unread_count"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "whatsapp_conversations_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_conversations_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_conversations_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    },{
      foreignKeyName: "whatsapp_conversations_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    }
                  ]
                },"whatsapp_messages": {
                  Row: {
                    "appointment_id": string | null,"body": string,"clinic_id": string,"conversation_id": string,"created_at": string,"direction": Database["public"]['Enums']["message_direction"],"error": string | null,"id": string,"kind": string,"provider_message_id": string | null,"sent_at": string | null,"status": Database["public"]['Enums']["message_status"],"status_updated_at": string | null
                  }
                  Insert: {
                    "appointment_id"?: string | null,"body"?: string,"clinic_id": string,"conversation_id": string,"created_at"?: string,"direction": Database["public"]['Enums']["message_direction"],"error"?: string | null,"id"?: string,"kind"?: string,"provider_message_id"?: string | null,"sent_at"?: string | null,"status": Database["public"]['Enums']["message_status"],"status_updated_at"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string | null,"body"?: string,"clinic_id"?: string,"conversation_id"?: string,"created_at"?: string,"direction"?: Database["public"]['Enums']["message_direction"],"error"?: string | null,"id"?: string,"kind"?: string,"provider_message_id"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["message_status"],"status_updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "whatsapp_messages_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_messages_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_messages_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    },{
      foreignKeyName: "whatsapp_messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "whatsapp_conversations"
      referencedColumns: ["id"]
    }
                  ]
                },"whatsapp_outbound_jobs": {
                  Row: {
                    "attempts": number,"clinic_id": string,"created_at": string,"id": string,"last_error": string | null,"locked_at": string | null,"max_attempts": number,"message_id": string,"next_attempt_at": string,"status": Database["public"]['Enums']["job_status"],"updated_at": string
                  }
                  Insert: {
                    "attempts"?: number,"clinic_id": string,"created_at"?: string,"id"?: string,"last_error"?: string | null,"locked_at"?: string | null,"max_attempts"?: number,"message_id": string,"next_attempt_at"?: string,"status"?: Database["public"]['Enums']["job_status"],"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"clinic_id"?: string,"created_at"?: string,"id"?: string,"last_error"?: string | null,"locked_at"?: string | null,"max_attempts"?: number,"message_id"?: string,"next_attempt_at"?: string,"status"?: Database["public"]['Enums']["job_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "whatsapp_outbound_jobs_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_outbound_jobs_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    },{
      foreignKeyName: "whatsapp_outbound_jobs_message_id_fkey"
      columns: ["message_id"]
isOneToOne: true
      referencedRelation: "whatsapp_messages"
      referencedColumns: ["id"]
    }
                  ]
                },"whatsapp_webhook_events": {
                  Row: {
                    "clinic_id": string | null,"error": string | null,"event_type": string,"id": number,"processed_at": string | null,"provider_event_id": string,"received_at": string
                  }
                  Insert: {
                    "clinic_id"?: string | null,"error"?: string | null,"event_type": string,"id"?: never,"processed_at"?: string | null,"provider_event_id": string,"received_at"?: string
                  }
                  Update: {
                    "clinic_id"?: string | null,"error"?: string | null,"event_type"?: string,"id"?: never,"processed_at"?: string | null,"provider_event_id"?: string,"received_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "whatsapp_webhook_events_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_webhook_events_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "my_memberships"
      referencedColumns: ["clinic_id"]
    }
                  ]
                }
          }
          Views: {
            "my_memberships": {
                  Row: {
                    "clinic_id": string | null,"default_locale": string | null,"is_active": boolean | null,"is_demo": boolean | null,"membership_id": string | null,"name": string | null,"name_ar": string | null,"plan_code": string | null,"role": Database["public"]['Enums']["member_role"] | null,"slug": string | null,"subscription_status": Database["public"]['Enums']["subscription_status"] | null,"timezone": string | null,"trial_ends_at": string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinics_plan_code_fkey"
      columns: ["plan_code"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["code"]
    }
                  ]
                }
          }
          Functions: {
            "add_member_by_email":
{ Args: { "p_clinic_id": string,"p_email": string,"p_role"?: Database["public"]['Enums']["member_role"] }; Returns: {
              "clinic_id": string,
"created_at": string,
"id": string,
"is_active": boolean,
"role": Database["public"]['Enums']["member_role"],
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "clinic_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"app_enqueue_outbound":
{ Args: { "p_appointment_id"?: string,"p_body": string,"p_clinic_id": string,"p_conversation_id": string,"p_kind": string }; Returns: {
              "appointment_id": string | null,
"body": string,
"clinic_id": string,
"conversation_id": string,
"created_at": string,
"direction": Database["public"]['Enums']["message_direction"],
"error": string | null,
"id": string,
"kind": string,
"provider_message_id": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["message_status"],
"status_updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "whatsapp_messages"
        isOneToOne: true
        isSetofReturn: false
      } },
"app_increment_usage":
{ Args: { "p_clinic_id": string,"p_metric": string,"p_n"?: number }; Returns: undefined
                           },
"book_appointment":
{ Args: { "p_clinic_id": string,"p_doctor_id": string,"p_duration_minutes"?: number,"p_notes"?: string,"p_override_hours"?: boolean,"p_patient_id": string,"p_source"?: Database["public"]['Enums']["appointment_source"],"p_starts_at": string,"p_status"?: Database["public"]['Enums']["appointment_status"] }; Returns: {
              "cancellation_reason": string | null,
"cancelled_at": string | null,
"clinic_id": string,
"confirmed_at": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"ends_at": string,
"id": string,
"notes": string | null,
"patient_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"starts_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"cancel_appointment":
{ Args: { "p_appointment_id": string,"p_reason"?: string }; Returns: {
              "cancellation_reason": string | null,
"cancelled_at": string | null,
"clinic_id": string,
"confirmed_at": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"ends_at": string,
"id": string,
"notes": string | null,
"patient_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"starts_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_outbound_jobs":
{ Args: { "p_clinic_id"?: string,"p_limit"?: number }; Returns: {
              "attempts": number,
"clinic_id": string,
"created_at": string,
"id": string,
"last_error": string | null,
"locked_at": string | null,
"max_attempts": number,
"message_id": string,
"next_attempt_at": string,
"status": Database["public"]['Enums']["job_status"],
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "whatsapp_outbound_jobs"
        isOneToOne: false
        isSetofReturn: true
      } },
"clinic_usage_summary":
{ Args: { "p_clinic_id": string }; Returns: Json
                           },
"complete_outbound_job":
{ Args: { "p_body"?: string,"p_job_id": string,"p_provider_message_id": string }; Returns: undefined
                           },
"create_clinic":
{ Args: { "p_locale"?: string,"p_name": string,"p_name_ar"?: string,"p_phone"?: string,"p_slug": string,"p_timezone"?: string }; Returns: {
              "address": string | null,
"created_at": string,
"default_locale": string,
"id": string,
"is_demo": boolean,
"name": string,
"name_ar": string | null,
"phone": string | null,
"plan_code": string,
"slug": string,
"subscription_status": Database["public"]['Enums']["subscription_status"],
"timezone": string,
"trial_ends_at": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "clinics"
        isOneToOne: true
        isSetofReturn: false
      } },
"dashboard_stats":
{ Args: { "p_clinic_id": string,"p_date"?: string }; Returns: Json
                           },
"enqueue_due_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"fail_outbound_job":
{ Args: { "p_error": string,"p_job_id": string,"p_retryable"?: boolean }; Returns: undefined
                           },
"get_available_slots":
{ Args: { "p_date": string,"p_doctor_id": string,"p_duration_minutes"?: number,"p_exclude_appointment_id"?: string,"p_respect_lead_time"?: boolean }; Returns: {
              "slot_end": string,"slot_start": string
            }[]
                           },
"mark_conversation_read":
{ Args: { "p_conversation_id": string }; Returns: undefined
                           },
"patient_cancel_appointment":
{ Args: { "p_appointment_id": string,"p_patient_id": string,"p_reason"?: string }; Returns: {
              "cancellation_reason": string | null,
"cancelled_at": string | null,
"clinic_id": string,
"confirmed_at": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"ends_at": string,
"id": string,
"notes": string | null,
"patient_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"starts_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"patient_confirm_appointment":
{ Args: { "p_appointment_id": string,"p_patient_id": string }; Returns: {
              "cancellation_reason": string | null,
"cancelled_at": string | null,
"clinic_id": string,
"confirmed_at": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"ends_at": string,
"id": string,
"notes": string | null,
"patient_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"starts_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"patient_reschedule_appointment":
{ Args: { "p_appointment_id": string,"p_patient_id": string,"p_starts_at": string }; Returns: {
              "cancellation_reason": string | null,
"cancelled_at": string | null,
"clinic_id": string,
"confirmed_at": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"ends_at": string,
"id": string,
"notes": string | null,
"patient_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"starts_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_inbound_message":
{ Args: { "p_body": string,"p_clinic_id": string,"p_phone": string,"p_provider_message_id": string }; Returns: Json
                           },
"reschedule_appointment":
{ Args: { "p_appointment_id": string,"p_doctor_id"?: string,"p_duration_minutes"?: number,"p_new_status"?: Database["public"]['Enums']["appointment_status"],"p_override_hours"?: boolean,"p_starts_at": string }; Returns: {
              "cancellation_reason": string | null,
"cancelled_at": string | null,
"clinic_id": string,
"confirmed_at": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"ends_at": string,
"id": string,
"notes": string | null,
"patient_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"starts_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"reset_demo_clinic":
{ Args: { "p_clinic_id": string }; Returns: undefined
                           },
"resolve_conversation":
{ Args: { "p_conversation_id": string }; Returns: {
              "appointment_id": string | null,
"clinic_id": string,
"context": NonNullable<Json>,
"created_at": string,
"escalated_at": string | null,
"escalation_reason": string | null,
"id": string,
"last_inbound_at": string | null,
"last_outbound_at": string | null,
"patient_id": string | null,
"phone": string,
"resolved_at": string | null,
"state": Database["public"]['Enums']["conversation_state"],
"unread_count": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "whatsapp_conversations"
        isOneToOne: true
        isSetofReturn: false
      } },
"send_reminder_now":
{ Args: { "p_appointment_id": string }; Returns: {
              "appointment_id": string | null,
"body": string,
"clinic_id": string,
"conversation_id": string,
"created_at": string,
"direction": Database["public"]['Enums']["message_direction"],
"error": string | null,
"id": string,
"kind": string,
"provider_message_id": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["message_status"],
"status_updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "whatsapp_messages"
        isOneToOne: true
        isSetofReturn: false
      } },
"send_whatsapp_message":
{ Args: { "p_body": string,"p_conversation_id": string }; Returns: {
              "appointment_id": string | null,
"body": string,
"clinic_id": string,
"conversation_id": string,
"created_at": string,
"direction": Database["public"]['Enums']["message_direction"],
"error": string | null,
"id": string,
"kind": string,
"provider_message_id": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["message_status"],
"status_updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "whatsapp_messages"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_appointment_status":
{ Args: { "p_appointment_id": string,"p_status": Database["public"]['Enums']["appointment_status"] }; Returns: {
              "cancellation_reason": string | null,
"cancelled_at": string | null,
"clinic_id": string,
"confirmed_at": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"ends_at": string,
"id": string,
"notes": string | null,
"patient_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"starts_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_whatsapp_credentials":
{ Args: { "p_access_token": string,"p_clinic_id": string }; Returns: undefined
                           },
"timemultirange":
{ Args: Record<PropertyKey, never>; Returns: unknown
                           },
"update_appointment_details":
{ Args: { "p_appointment_id": string,"p_notes"?: string,"p_patient_id"?: string }; Returns: {
              "cancellation_reason": string | null,
"cancelled_at": string | null,
"clinic_id": string,
"confirmed_at": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"ends_at": string,
"id": string,
"notes": string | null,
"patient_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"starts_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"whatsapp_credentials_status":
{ Args: { "p_clinic_id": string }; Returns: Json
                           }
          }
          Enums: {
            "actor_type": "user"|"patient"|"system","appointment_source": "reception"|"whatsapp"|"demo"|"system","appointment_status": "scheduled"|"pending_confirmation"|"confirmed"|"cancelled"|"completed"|"no_show","conversation_state": "idle"|"awaiting_confirmation"|"awaiting_reschedule_choice"|"awaiting_reschedule_confirm"|"escalated","job_status": "pending"|"processing"|"done"|"failed"|"dead","member_role": "owner"|"admin"|"receptionist"|"doctor","message_direction": "inbound"|"outbound","message_status": "queued"|"sent"|"delivered"|"read"|"failed"|"received","reminder_status": "pending"|"sent"|"failed"|"skipped","subscription_status": "trial"|"active"|"past_due"|"cancelled","whatsapp_provider": "mock"|"cloud_api"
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
  "public": {
          Enums: {
            "actor_type": ["user", "patient", "system"],"appointment_source": ["reception", "whatsapp", "demo", "system"],"appointment_status": ["scheduled", "pending_confirmation", "confirmed", "cancelled", "completed", "no_show"],"conversation_state": ["idle", "awaiting_confirmation", "awaiting_reschedule_choice", "awaiting_reschedule_confirm", "escalated"],"job_status": ["pending", "processing", "done", "failed", "dead"],"member_role": ["owner", "admin", "receptionist", "doctor"],"message_direction": ["inbound", "outbound"],"message_status": ["queued", "sent", "delivered", "read", "failed", "received"],"reminder_status": ["pending", "sent", "failed", "skipped"],"subscription_status": ["trial", "active", "past_due", "cancelled"],"whatsapp_provider": ["mock", "cloud_api"]
          }
        }
} as const

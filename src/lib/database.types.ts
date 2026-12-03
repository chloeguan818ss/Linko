
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "bug_reports": {
                  Row: {
                    "created_at": string | null,"id": string,"message": string,"page": string | null,"resolved_at": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"id"?: string,"message": string,"page"?: string | null,"resolved_at"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string | null,"id"?: string,"message"?: string,"page"?: string | null,"resolved_at"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bug_reports_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"item_opens": {
                  Row: {
                    "id": string,"opened_at": string | null,"saved_item_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"opened_at"?: string | null,"saved_item_id": string,"user_id"?: string
                  }
                  Update: {
                    "id"?: string,"opened_at"?: string | null,"saved_item_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_opens_saved_item_id_fkey"
      columns: ["saved_item_id"]
isOneToOne: false
      referencedRelation: "saved_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_opens_saved_item_id_fkey"
      columns: ["saved_item_id"]
isOneToOne: false
      referencedRelation: "saved_items_view"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_opens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"item_places": {
                  Row: {
                    "activity": string | null,"added_by": string,"created_at": string,"google_place_id": string | null,"id": string,"latitude": number | null,"location_confirmed": boolean,"location_hint": string | null,"longitude": number | null,"name": string,"place_fetched_at": string | null,"place_lookup_at": string | null,"position": number,"saved_item_id": string,"updated_at": string,"user_id": string,"when_text": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "activity"?: string | null,"added_by"?: string,"created_at"?: string,"google_place_id"?: string | null,"id"?: string,"latitude"?: number | null,"location_confirmed"?: boolean,"location_hint"?: string | null,"longitude"?: number | null,"name": string,"place_fetched_at"?: string | null,"place_lookup_at"?: string | null,"position"?: number,"saved_item_id": string,"updated_at"?: string,"user_id": string,"when_text"?: string | null
                  }
                  Update: {
                    "activity"?: string | null,"added_by"?: string,"created_at"?: string,"google_place_id"?: string | null,"id"?: string,"latitude"?: number | null,"location_confirmed"?: boolean,"location_hint"?: string | null,"longitude"?: number | null,"name"?: string,"place_fetched_at"?: string | null,"place_lookup_at"?: string | null,"position"?: number,"saved_item_id"?: string,"updated_at"?: string,"user_id"?: string,"when_text"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_places_saved_item_id_fkey"
      columns: ["saved_item_id"]
isOneToOne: false
      referencedRelation: "saved_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_places_saved_item_id_fkey"
      columns: ["saved_item_id"]
isOneToOne: false
      referencedRelation: "saved_items_view"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_places_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"places_api_usage": {
                  Row: {
                    "calls": number,"day": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calls"?: number,"day": string
                  }
                  Update: {
                    "calls"?: number,"day"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "capture_code_created_at": string | null,"capture_code_hash": string | null,"created_at": string | null,"display_name": string | null,"id": string,"timezone": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "capture_code_created_at"?: string | null,"capture_code_hash"?: string | null,"created_at"?: string | null,"display_name"?: string | null,"id": string,"timezone"?: string | null
                  }
                  Update: {
                    "capture_code_created_at"?: string | null,"capture_code_hash"?: string | null,"created_at"?: string | null,"display_name"?: string | null,"id"?: string,"timezone"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"saved_items": {
                  Row: {
                    "address": string | null,"ai_category": string | null,"ai_confidence": number | null,"author_handle": string | null,"author_name": string | null,"caption": string | null,"capture_error": string | null,"capture_status": string,"category": string | null,"category_confirmed": boolean | null,"completed_at": string | null,"dismiss_reason": string | null,"event_starts_at": string | null,"google_place_id": string | null,"id": string,"image_url": string | null,"last_opened_at": string | null,"latitude": number | null,"location_confirmed": boolean | null,"location_hint": string | null,"longitude": number | null,"needs_others": boolean | null,"place_fetched_at": string | null,"place_lookup_at": string | null,"place_name": string | null,"place_names": string | null,"plan_status": string | null,"post_id": string | null,"price_level": number | null,"ready_at": string | null,"resolved_url": string | null,"saved_at": string | null,"scheduled_at": string | null,"search_keywords": (string)[] | null,"search_tsv": unknown,"source_app": string | null,"source_url": string,"subcategory": string | null,"summary": string | null,"title": string | null,"topic": string | null,"updated_at": string | null,"user_id": string,"user_note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"ai_category"?: string | null,"ai_confidence"?: number | null,"author_handle"?: string | null,"author_name"?: string | null,"caption"?: string | null,"capture_error"?: string | null,"capture_status"?: string,"category"?: string | null,"category_confirmed"?: boolean | null,"completed_at"?: string | null,"dismiss_reason"?: string | null,"event_starts_at"?: string | null,"google_place_id"?: string | null,"id"?: string,"image_url"?: string | null,"last_opened_at"?: string | null,"latitude"?: number | null,"location_confirmed"?: boolean | null,"location_hint"?: string | null,"longitude"?: number | null,"needs_others"?: boolean | null,"place_fetched_at"?: string | null,"place_lookup_at"?: string | null,"place_name"?: string | null,"place_names"?: string | null,"plan_status"?: string | null,"post_id"?: string | null,"price_level"?: number | null,"ready_at"?: string | null,"resolved_url"?: string | null,"saved_at"?: string | null,"scheduled_at"?: string | null,"search_keywords"?: (string)[] | null,"search_tsv"?: never,"source_app"?: string | null,"source_url": string,"subcategory"?: string | null,"summary"?: string | null,"title"?: string | null,"topic"?: string | null,"updated_at"?: string | null,"user_id": string,"user_note"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"ai_category"?: string | null,"ai_confidence"?: number | null,"author_handle"?: string | null,"author_name"?: string | null,"caption"?: string | null,"capture_error"?: string | null,"capture_status"?: string,"category"?: string | null,"category_confirmed"?: boolean | null,"completed_at"?: string | null,"dismiss_reason"?: string | null,"event_starts_at"?: string | null,"google_place_id"?: string | null,"id"?: string,"image_url"?: string | null,"last_opened_at"?: string | null,"latitude"?: number | null,"location_confirmed"?: boolean | null,"location_hint"?: string | null,"longitude"?: number | null,"needs_others"?: boolean | null,"place_fetched_at"?: string | null,"place_lookup_at"?: string | null,"place_name"?: string | null,"place_names"?: string | null,"plan_status"?: string | null,"post_id"?: string | null,"price_level"?: number | null,"ready_at"?: string | null,"resolved_url"?: string | null,"saved_at"?: string | null,"scheduled_at"?: string | null,"search_keywords"?: (string)[] | null,"search_tsv"?: never,"source_app"?: string | null,"source_url"?: string,"subcategory"?: string | null,"summary"?: string | null,"title"?: string | null,"topic"?: string | null,"updated_at"?: string | null,"user_id"?: string,"user_note"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_items_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "saved_items_view": {
                  Row: {
                    "address": string | null,"ai_category": string | null,"ai_confidence": number | null,"author_handle": string | null,"author_name": string | null,"caption": string | null,"capture_error": string | null,"capture_status": string,"category": string | null,"category_confirmed": boolean | null,"completed_at": string | null,"dismiss_reason": string | null,"effective_error": string | null,"effective_status": string | null,"event_starts_at": string | null,"google_place_id": string | null,"id": string,"image_url": string | null,"last_opened_at": string | null,"latitude": number | null,"location_confirmed": boolean | null,"location_hint": string | null,"longitude": number | null,"needs_location": boolean | null,"needs_others": boolean | null,"place_count": number | null,"place_fetched_at": string | null,"place_lookup_at": string | null,"place_name": string | null,"place_names": string | null,"plan_status": string | null,"post_id": string | null,"price_level": number | null,"ready_at": string | null,"resolved_url": string | null,"saved_at": string | null,"scheduled_at": string | null,"search_keywords": (string)[] | null,"search_tsv": unknown,"source_app": string | null,"source_url": string,"subcategory": string | null,"summary": string | null,"title": string | null,"topic": string | null,"updated_at": string | null,"user_id": string,"user_note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "address"?: string | null,"ai_category"?: string | null,"ai_confidence"?: number | null,"author_handle"?: string | null,"author_name"?: string | null,"caption"?: string | null,"capture_error"?: string | null,"capture_status"?: string | null,"category"?: string | null,"category_confirmed"?: boolean | null,"completed_at"?: string | null,"dismiss_reason"?: string | null,"effective_error"?: never,"effective_status"?: never,"event_starts_at"?: string | null,"google_place_id"?: string | null,"id"?: string | null,"image_url"?: string | null,"last_opened_at"?: string | null,"latitude"?: number | null,"location_confirmed"?: boolean | null,"location_hint"?: string | null,"longitude"?: number | null,"needs_location"?: never,"needs_others"?: boolean | null,"place_count"?: never,"place_fetched_at"?: string | null,"place_lookup_at"?: string | null,"place_name"?: string | null,"place_names"?: string | null,"plan_status"?: string | null,"post_id"?: string | null,"price_level"?: number | null,"ready_at"?: string | null,"resolved_url"?: string | null,"saved_at"?: string | null,"scheduled_at"?: string | null,"search_keywords"?: (string)[] | null,"search_tsv"?: unknown,"source_app"?: string | null,"source_url"?: string | null,"subcategory"?: string | null,"summary"?: string | null,"title"?: string | null,"topic"?: string | null,"updated_at"?: string | null,"user_id"?: string | null,"user_note"?: string | null
                         }
                        Update: {
                           "address"?: string | null,"ai_category"?: string | null,"ai_confidence"?: number | null,"author_handle"?: string | null,"author_name"?: string | null,"caption"?: string | null,"capture_error"?: string | null,"capture_status"?: string | null,"category"?: string | null,"category_confirmed"?: boolean | null,"completed_at"?: string | null,"dismiss_reason"?: string | null,"effective_error"?: never,"effective_status"?: never,"event_starts_at"?: string | null,"google_place_id"?: string | null,"id"?: string | null,"image_url"?: string | null,"last_opened_at"?: string | null,"latitude"?: number | null,"location_confirmed"?: boolean | null,"location_hint"?: string | null,"longitude"?: number | null,"needs_location"?: never,"needs_others"?: boolean | null,"place_count"?: never,"place_fetched_at"?: string | null,"place_lookup_at"?: string | null,"place_name"?: string | null,"place_names"?: string | null,"plan_status"?: string | null,"post_id"?: string | null,"price_level"?: number | null,"ready_at"?: string | null,"resolved_url"?: string | null,"saved_at"?: string | null,"scheduled_at"?: string | null,"search_keywords"?: (string)[] | null,"search_tsv"?: unknown,"source_app"?: string | null,"source_url"?: string | null,"subcategory"?: string | null,"summary"?: string | null,"title"?: string | null,"topic"?: string | null,"updated_at"?: string | null,"user_id"?: string | null,"user_note"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "saved_items_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "clear_expired_place_coordinates":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"prefix_tsquery":
{ Args: { "q": string }; Returns: unknown
                           },
"search_saved_items":
{ Args: { "q": string }; Returns: {
              "address": string | null,
"ai_category": string | null,
"ai_confidence": number | null,
"author_handle": string | null,
"author_name": string | null,
"caption": string | null,
"capture_error": string | null,
"capture_status": string,
"category": string | null,
"category_confirmed": boolean | null,
"completed_at": string | null,
"dismiss_reason": string | null,
"effective_error": string | null,
"effective_status": string | null,
"event_starts_at": string | null,
"google_place_id": string | null,
"id": string,
"image_url": string | null,
"last_opened_at": string | null,
"latitude": number | null,
"location_confirmed": boolean | null,
"location_hint": string | null,
"longitude": number | null,
"needs_location": boolean | null,
"needs_others": boolean | null,
"place_count": number | null,
"place_fetched_at": string | null,
"place_lookup_at": string | null,
"place_name": string | null,
"place_names": string | null,
"plan_status": string | null,
"post_id": string | null,
"price_level": number | null,
"ready_at": string | null,
"resolved_url": string | null,
"saved_at": string | null,
"scheduled_at": string | null,
"search_keywords": (string)[] | null,
"search_tsv": unknown,
"source_app": string | null,
"source_url": string,
"subcategory": string | null,
"summary": string | null,
"title": string | null,
"topic": string | null,
"updated_at": string | null,
"user_id": string,
"user_note": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "saved_items_view"
        isOneToOne: false
        isSetofReturn: true
      } },
"sync_item_first_place":
{ Args: { "item": string }; Returns: undefined
                           },
"use_places_call":
{ Args: { "daily_limit": number }; Returns: boolean
                           }
          }
          Enums: {
            [_ in never]: never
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
            
          }
        }
} as const

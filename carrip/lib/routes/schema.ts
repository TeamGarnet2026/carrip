import { z } from 'zod'
import { FUEL_TYPES } from '@/lib/routes/fuel'

const fuelTypeSchema = z.enum(FUEL_TYPES)

export const vehicleSchema = z
  .object({
    type: z.string().min(1),
    fuel_km_l: z.number().min(1).max(200).optional(),
    fuel_type: fuelTypeSchema.optional(),
    capacity: z.number().int().min(1).max(15).optional(),
  })
  .superRefine((vehicle, ctx) => {
    if (vehicle.type === 'custom' && !vehicle.fuel_type) {
      ctx.addIssue({
        code: 'custom',
        message: 'カスタム車種では fuel_type（diesel / regular / premium）が必須です',
        path: ['fuel_type'],
      })
    }
  })

export const routeGenerateSchema = z.object({
  origin: z.string().min(1),
  origin_location: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
  prefecture: z.array(z.string()).min(1).max(5),
  departure_date: z.string().min(1),
  days: z.number().int().min(1).max(7),
  people: z.number().int().min(1).max(15),
  vehicle: vehicleSchema,
  vehicles: z.array(vehicleSchema).min(1).max(15).optional(),
  budget_per_person: z.number().int().positive().optional(),
  preferences: z.array(z.string()).optional(),
  options: z
    .object({
      use_highway: z.boolean().optional(),
      departure_time: z.string().optional(),
      max_drive_min: z
        .number()
        .int()
        .refine((value) => value === 0 || (value >= 30 && value <= 240), {
          message: 'max_drive_min は 0（交代なし）または 30〜240 です',
        })
        .optional(),
      etc_card: z.boolean().optional(),
      round_trip: z.boolean().optional(),
    })
    .optional(),
})

export const routeStopEditSchema = z.object({
  place_id: z.string().min(1),
  name: z.string().min(1),
  address: z.string().min(1),
  lat: z.number(),
  lng: z.number(),
  category: z.string().optional(),
  is_rest_stop: z.boolean().optional(),
  stay_minutes: z.number().int().min(0).max(720).optional(),
  parking_yen: z.number().int().min(0).max(100000).optional(),
  parking_source: z
    .enum(['places', 'category_default', 'free', 'manual', 'estimate'])
    .optional(),
  admission_yen_per_person: z.number().int().min(0).max(100000).optional(),
  rating: z.number().min(0).max(5).optional(),
  user_rating_count: z.number().int().min(0).optional(),
})

/** 行き先として選べる上限（運転交代地点は別枠で自動挿入される） */
export const MAX_SELECTED_SPOTS = 10

export const routeBuildSchema = z.object({
  request: routeGenerateSchema,
  stops: z.array(routeStopEditSchema).min(1).max(MAX_SELECTED_SPOTS),
  order_mode: z.enum(['auto', 'manual']),
})

export type RouteBuildInput = z.infer<typeof routeBuildSchema>

export const routeRecalculateSchema = z.object({
  request: routeGenerateSchema,
  route_id: z.string().min(1),
  // 選んだ行き先に、自動挿入された運転交代地点が加わる
  stops: z.array(routeStopEditSchema).min(1).max(25),
})

export type RouteRecalculateInput = z.infer<typeof routeRecalculateSchema>

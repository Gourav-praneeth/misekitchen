export type Category = 'Protein' | 'Produce' | 'Dairy' | 'Pantry' | 'Other'
export type Location = 'Fridge' | 'Freezer' | 'Pantry'
export type FoodGroup = 'Protein' | 'Produce' | 'Dairy & alternatives' | 'Grains & starches' | 'Legumes' | 'Nuts & seeds' | 'Spices & seasonings' | 'Condiments & oils' | 'Other'
export type StorageCondition = 'ambient' | 'chilled' | 'frozen'
export type FreshnessPolicy = 'tracked' | 'none'

export type StorageArea = {
  id: string
  name: string
  condition: StorageCondition
  sortOrder: number
  archivedAt?: string | null
}

export type ProductSource = 'open-food-facts' | 'household'

export type ProductMetadata = {
  barcode?: string | null
  brand?: string | null
  productImageUrl?: string | null
  packageAmount?: number | null
  packageUnit?: string | null
  productSource?: ProductSource | null
}

export type InventoryItem = ProductMetadata & {
  id: string
  name: string
  emoji: string
  quantity: number
  unit: string
  category: Category
  location: Location
  foodGroup?: FoodGroup
  storageAreaId?: string
  freshnessPolicy?: FreshnessPolicy
  expiresIn: number | null
  expiresOn?: string | null
}

export type HouseholdProduct = ProductMetadata & {
  barcode: string
  name: string
  emoji: string
  unit: string
  category: Category
  location: Location
  foodGroup?: FoodGroup
  storageAreaId?: string
  freshnessPolicy?: FreshnessPolicy
}

export type RecipeIngredient = {
  original?: string
  prefix?: string
  group?: string
  name: string
  amount: number
  unit: string
}

export type Recipe = {
  mealPrep?: {
    minutes: number
    slot: MealSlot
    overnight?: boolean
    guidance: string
  }
  details?: import("./importModel").Details
  revision?: string
  lastUsed?: string
  id: string
  name: string
  description: string
  time: number
  servings: number
  protein: number
  accent: string
  emoji: string
  ingredients: RecipeIngredient[]
  instructions?: string[]
  source?: 'mise' | 'user' | 'spoonacular'
  externalId?: number | null
  sourceUrl?: string | null
  imageUrl?: string | null
}

export type GroceryPurchase = ProductMetadata & {
  packageCount: number
  packageSize: number
  packageUnit: string
  location?: Location
  foodGroup?: FoodGroup
  storageAreaId?: string
  freshnessPolicy?: FreshnessPolicy
  expiresOn?: string | null
}

export type GroceryItem = RecipeIngredient & {
  checked: boolean
  category?: Category
  purchase?: GroceryPurchase
  emoji?: string
  id?: string
  createdAt?: string | null
  createdBy?: string | null
}

export type HouseholdFoodMapping = {
  normalizedName: string
  displayName: string
  emoji: string
  category: Category
  location: Location
  foodGroup?: FoodGroup
  storageAreaId?: string
  freshnessPolicy?: FreshnessPolicy
}

export type GroceryStapleGroup = {
  id: string
  name: string
  sortOrder: number
}

export type GroceryStaple = RecipeIngredient & {
  id: string
  groupId: string
  sortOrder: number
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export type MealPlanEntry = {
  // Local queue metadata linking a whole meal until the shared save completes.
  transferGroup?: string
  leftover?: boolean
  occurrence?: string
  status?: 'pending' | 'cooking' | 'cooked' | 'skipped'
  completion?: CookingHistoryEntry
  id: string
  date: string
  recipeId: string
  servings: number
  mealSlot: MealSlot
}

export type MealPlanTemplateEntry = {
  scope?: 'meal'
  leftover?: boolean
  dayOffset: number
  recipeId: string
  servings: number
  mealSlot: MealSlot
}

export type MealPlanTemplate = {
  id: string
  name: string
  entries: MealPlanTemplateEntry[]
}

export type CookingHistoryEntry = {
  id: string
  recipeId: string
  recipeName: string
  recipeEmoji: string
  servings: number
  timeMinutes: number
  cookedAt: string
  cookedByUserId: string | null
  cookedByName: string
}

export type HouseholdSummary = {
  id: string
  name: string
  role: 'owner' | 'member'
  memberCount: number
}

export type HouseholdMember = {
  userId: string
  displayName: string
  role: 'owner' | 'member'
  joinedAt: string
}

export type HouseholdInvite = {
  code: string
  expiresAt: string
  useCount: number
  maxUses: number
}

export type HouseholdActivity = {
  id: string
  actorUserId: string | null
  actorName: string
  action: string
  entityType: string
  entityId: string | null
  description: string
  createdAt: string
}

export type DietPreference = 'Vegetarian' | 'Vegan' | 'Pescetarian' | 'Ketogenic' | 'Paleo' | 'Whole30' | 'Low FODMAP'
export type FoodIntolerance = 'Dairy' | 'Egg' | 'Gluten' | 'Grain' | 'Peanut' | 'Seafood' | 'Sesame' | 'Shellfish' | 'Soy' | 'Sulfite' | 'Tree Nut' | 'Wheat'

export type FoodPreferences = {
  diet: DietPreference | ''
  intolerances: FoodIntolerance[]
  excludedIngredients: string[]
}

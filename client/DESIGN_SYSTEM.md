# Budgeting App Design System
*A comprehensive design system for young professionals seeking calm, reassuring financial control*

## Design Philosophy

**Core Principles:**
- **Lagom** - Swedish concept of "just the right amount" - perfect balance without excess
- **Functionality First** - Every element serves a clear purpose
- **Trustworthy Simplicity** - Clean, honest design that builds confidence
- **Calm Control** - Interface that reduces financial anxiety while empowering users

**Emotional Goals:**
- Users feel in control and capable
- Financial data appears approachable, not overwhelming
- Interface feels stable and trustworthy
- Experience reduces financial stress

---

## Color Palette

### Primary Colors

**Base Palette:**
- **Pure White**: `#FFFFFF` - Primary background, card surfaces
- **Soft White**: `#FAFAFA` - Secondary backgrounds, subtle separation
- **Light Gray**: `#F5F5F5` - Disabled states, inactive elements
- **Medium Gray**: `#E0E0E0` - Borders, dividers
- **Dark Gray**: `#6B7280` - Secondary text, subtle information
- **Charcoal**: `#374151` - Primary text, strong contrast elements
- **Deep Charcoal**: `#1F2937` - Headers, maximum contrast

**Nordic Blue Accent System:**
- **Primary Nordic Blue**: `#5B82C4` - Main accent, primary actions
- **Light Nordic Blue**: `#E8F0FE` - Backgrounds, hover states
- **Deep Nordic Blue**: `#3D5A96` - Pressed states, strong CTAs

### Data Visualization Palette

**Sophisticated Emotional Colors:**
- **Success Green**: `#059669` - Positive values, budget under target
- **Success Light**: `#ECFDF5` - Success backgrounds
- **Warning Amber**: `#D97706` - Caution, approaching limits
- **Warning Light**: `#FFFBEB` - Warning backgrounds
- **Error Red**: `#DC2626` - Over budget, negative values
- **Error Light**: `#FEF2F2` - Error backgrounds
- **Neutral Slate**: `#64748B` - Neutral data, comparisons
- **Progress Purple**: `#7C3AED` - Goals, future projections

**Category Colors:**
Each category keeps one color on every screen and chart: `useCategoryColor()` (`src/lib/category-colors.ts`) assigns them by the category's alphabetical position from `chartColorSequence` (`src/lib/chart-colors.ts`). The sequence alternates warm and cool hues with a single amber, so neighbouring categories stay distinct in a stacked chart:
1. `#5B82C4` (Nordic Blue)
2. `#059669` (Success Green)
3. `#7C3AED` (Progress Purple)
4. `#D97706` (Warning Amber)
5. `#0891B2` (Cyan)
6. `#DC2626` (Error Red)
7. `#64748B` (Neutral Slate)
8. `#65A30D` (Lime), then Pink `#DB2777`, Indigo `#4338CA`, Teal `#0D9488`, Orange `#EA580C`, Sky `#0284C7` and Ochre `#A16207`

Uncategorized data is gray `#9CA3AF`.

---

## Typography

### Font Families

**Headings - Geometric Sans-Serif:**
- **Primary**: Inter (fallback: system-ui, -apple-system, sans-serif)
- **Purpose**: Clean, modern, trustworthy headlines and navigation

**Body Text - Humanist Sans-Serif:**
- **Primary**: Source Sans Pro (fallback: -apple-system, BlinkMacSystemFont, sans-serif)
- **Purpose**: Warm, readable body text and interface elements

### Type Scale

**Display Text:**
- **Size**: 48px | **Weight**: 700 | **Line Height**: 1.1 | **Letter Spacing**: -0.02em
- **Usage**: Hero sections, major landing elements

**H1 Headers:**
- **Size**: 36px | **Weight**: 600 | **Line Height**: 1.2 | **Letter Spacing**: -0.01em
- **Usage**: Page titles, primary navigation

**H2 Headers:**
- **Size**: 28px | **Weight**: 600 | **Line Height**: 1.3
- **Usage**: Section headers, card titles

**H3 Headers:**
- **Size**: 22px | **Weight**: 500 | **Line Height**: 1.4
- **Usage**: Subsection headers, component titles

**H4 Headers:**
- **Size**: 18px | **Weight**: 500 | **Line Height**: 1.4
- **Usage**: Small section headers, form labels

**Body Large:**
- **Size**: 16px | **Weight**: 400 | **Line Height**: 1.6
- **Usage**: Primary body text, descriptions

**Body Regular:**
- **Size**: 14px | **Weight**: 400 | **Line Height**: 1.5
- **Usage**: Interface text, secondary information

**Body Small:**
- **Size**: 12px | **Weight**: 400 | **Line Height**: 1.4
- **Usage**: Captions, metadata, fine print

**Button Text:**
- **Size**: 14px | **Weight**: 500 | **Line Height**: 1.2
- **Usage**: All interactive elements

---

## Spacing System

### Base Unit: 8px

**Spacing Scale:**
- **XS**: 4px - Fine adjustments, icon padding
- **SM**: 8px - Element internal spacing
- **MD**: 16px - Component spacing, small gaps
- **LG**: 24px - Section spacing, card padding
- **XL**: 32px - Major section breaks
- **2XL**: 48px - Page section separation
- **3XL**: 64px - Hero sections, major layouts

**Common Spacing Combinations:**
- **Card Internal**: 24px padding
- **Button Padding**: 12px vertical, 20px horizontal
- **Form Field Spacing**: 16px between fields
- **Section Margins**: 48px between major sections

---

## Layout Principles

### Grid System
- **Desktop**: 12-column grid, 1200px max-width, 24px gutters
- **Tablet**: 8-column grid, 768px breakpoint, 16px gutters
- **Mobile**: 4-column grid, 320px min-width, 16px gutters

### Content Hierarchy
- **Primary Content**: 60% width on desktop
- **Secondary Sidebar**: 30% width on desktop
- **Navigation**: Fixed or sticky positioning
- **White Space**: Generous padding, never cramped

---

## Component Library

### Buttons

**Primary Button:**
- **Background**: Deep Nordic Blue `#3D5A96` (white text on Nordic Blue `#5B82C4` is only 3.9:1, below WCAG AA; keep `#5B82C4` for outlines, links and accents)
- **Text**: White `#FFFFFF`
- **Padding**: 12px vertical, 24px horizontal
- **Border Radius**: 8px
- **Hover**: `#2F4877`, a step darker than Deep Nordic Blue
- **Animation**: 150ms ease-out background transition

**Secondary Button:**
- **Background**: Transparent
- **Text**: Nordic Blue `#5B82C4`
- **Border**: 1px solid Nordic Blue
- **Hover**: Light Nordic Blue `#E8F0FE` background

**Ghost Button:**
- **Background**: Transparent
- **Text**: Charcoal `#374151`
- **Hover**: Light Gray `#F5F5F5` background

### Form Elements

**Input Fields:**
- **Background**: White `#FFFFFF`
- **Border**: 1px solid Medium Gray `#E0E0E0`
- **Border Radius**: 6px
- **Padding**: 12px 16px
- **Focus**: Nordic Blue border, Light Nordic Blue shadow
- **Font**: Source Sans Pro, 14px

**Select Dropdowns:**
- **Same styling as inputs**
- **Chevron Icon**: Dark Gray `#6B7280`
- **Hover**: Medium Gray `#E0E0E0` background

### Cards

**Standard Card:**
- **Background**: White `#FFFFFF`
- **Border**: None
- **Shadow**: 0 1px 3px rgba(0, 0, 0, 0.1)
- **Border Radius**: 12px
- **Padding**: 24px

**Interactive Card:**
- **Hover**: 0 4px 6px rgba(0, 0, 0, 0.1) shadow
- **Transition**: 150ms ease-out

### Navigation

The app has three destinations: Inbox, Spending and Accounts. Settings, sync and log out sit apart from them.

**Sidebar (desktop, 1024px and up):**
- **Background**: Soft White `#FAFAFA`, 1px right border
- **Width**: 240px, fixed
- **Active State**: White background, subtle shadow and hairline ring, Charcoal text
- **Footer**: Sync, Settings and Log out at the bottom
- **Count Badge**: The Inbox shows its unfiled count in a Deep Nordic Blue pill with white text

**Bottom Tabs (phones and tablets):**
- **Background**: White, 1px top border, respects the safe-area inset
- **Items**: Icon above a 12px label; active tab in Nordic Blue
- **No Top Bar**: Each page's own header carries what it needs, leaving the screen to content. On phones, Sync and Log out live in Settings

### Amounts

Use the `Money` component (`src/components/Money.tsx`) for every amount.
- **Money out** (positive amounts, most transactions): plain, e.g. `$64.50`
- **Money in** (negative amounts): a `+` and Success Green text (`text-emerald-700`), e.g. `+$32.25`
- **Figures**: `tabular-nums`, right-aligned in lists
- **Net results in words**: Say "Saved $1,935.00" or "Spent $65.00 more than came in" rather than showing a signed number that could be misread

### Choosing and Filtering

**Segmented Control** (`src/components/ui/segmented.tsx`): A few mutually exclusive views side by side, such as Month and Year or By category and By date. A radiogroup; the selected option is Charcoal with white text.

**Chips:** Fully rounded toggles (`aria-pressed`) for quick choices, such as categories when filing (with a dot of the category's color), friends in a split, or "Exclude rent". Selected chips are Charcoal with white text.

**Filters:** Secondary filters stay behind a "Filters" button that toggles a panel below it and shows how many are on, e.g. "Filters (2)". On phones the button can be icon-only. Search stays visible.

**Notices:** Put a notice next to the number or choice it affects, and say what to do about it.
- **Information** (unfiled transactions leave a period's totals incomplete, a rule suggests a name for linked transactions): `#F4F6FA` box, Charcoal text, Nordic Blue icon, linking or offering the action that resolves it
- **Warning** (a friend you're about to split with already paid you back): Warning Light `#FFFBEB` box with `text-amber-900`, `role="status"`

---

## Iconography

### Style Guidelines
- **Style**: Outline icons, 2px stroke weight
- **Size**: 16px, 20px, 24px standard sizes
- **Color**: Inherits text color or Dark Gray `#6B7280`
- **Corner Radius**: 2px for icon backgrounds

### Common Icons
- **Financial**: Dollar sign, trending up/down, pie chart
- **Actions**: Plus, minus, edit, delete, settings
- **Navigation**: Menu, arrow left/right, home, profile
- **Status**: Check circle, warning triangle, info circle

---

## Data Visualization Guidelines

### Chart Styling
- **Background**: White `#FFFFFF`
- **Grid Lines**: Light Gray `#F5F5F5`
- **Axis Labels**: Dark Gray `#6B7280`, 12px Source Sans Pro
- **Data Labels**: Charcoal `#374151`, 11px Source Sans Pro

### Color Usage Rules
1. **Green** for positive financial outcomes
2. **Red** for negative or concerning data
3. **Nordic Blue** for neutral/informational data
4. **Purple** for future projections and goals
5. **Amber** for warnings and attention items

### Accessibility
- **Contrast Ratios**: Minimum 4.5:1 for normal text, 3:1 for large text
- **Color Independence**: Never rely solely on color to convey information
- **Pattern Support**: Use patterns or shapes alongside colors

---

## Interaction Patterns

### Micro-Animations
**Button Interactions:**
- **Hover**: 150ms ease-out scale(1.02) + background color change
- **Click**: 100ms ease-in scale(0.98) then return

**Card Interactions:**
- **Hover**: 200ms ease-out shadow increase + slight upward movement
- **Loading States**: Subtle pulse animation

**Form Feedback:**
- **Success**: Green checkmark with 200ms fade-in
- **Error**: Red border with gentle shake animation
- **Loading**: Nordic Blue progress indicator

### Page Transitions
- **Route Changes**: 300ms ease-out fade + slide
- **Modal Overlays**: 250ms ease-out background fade + content scale
- **Sidebar Toggle**: 200ms ease-out width animation

### Loading States
- **Skeleton Screens**: Light Gray `#F5F5F5` with subtle shimmer
- **Progress Bars**: Nordic Blue fill with smooth animation
- **Spinners**: Minimal, Nordic Blue accent

---

## Accessibility Standards

### WCAG 2.1 AA Compliance
- **Color Contrast**: All text meets minimum contrast ratios
- **Focus Indicators**: 2px Nordic Blue outline, 2px offset
- **Screen Reader**: Semantic HTML, proper ARIA labels
- **Keyboard Navigation**: All interactive elements accessible via keyboard

### Inclusive Design
- **Large Click Targets**: Minimum 44px touch targets
- **Clear Labels**: Every form field properly labeled
- **Error Messages**: Clear, actionable error descriptions
- **Alternative Text**: All images and icons have alt text

---

## Usage Guidelines

### Do's
- Use generous white space to create calm, breathing room
- Maintain consistent spacing using the 8px base unit
- Apply Nordic Blue sparingly for maximum impact
- Keep interface elements simple and functional
- Use animations to provide clear feedback

### Don'ts
- Don't overcrowd interfaces with too many elements
- Don't introduce colors outside the category colors in a data visualization
- Don't create interactions without clear feedback
- Don't sacrifice accessibility for aesthetics
- Don't use decoration that doesn't serve a functional purpose

---

## Brand Voice Integration

### Tone of Voice
- **Calm**: Never urgent or anxiety-inducing
- **Supportive**: Helpful guidance, not condescending
- **Clear**: Simple language, no financial jargon
- **Encouraging**: Celebrates small wins and progress

### Messaging Principles
- **Transparency**: Always show users exactly where they stand
- **Progress-Oriented**: Focus on improvement, not perfection
- **Educational**: Help users understand their financial patterns
- **Non-Judgmental**: Support all financial situations equally

This design system creates a foundation for a trustworthy, calming budgeting experience that empowers young professionals to take control of their financial future with confidence and clarity.

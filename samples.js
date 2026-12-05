(function (global) {
  function svgCardDataUrl(bgTop, bgBottom, accent, emoji, subtitle) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bgTop}" />
          <stop offset="100%" stop-color="${bgBottom}" />
        </linearGradient>
      </defs>
      <rect width="640" height="480" fill="url(#g)" />
      <circle cx="320" cy="215" r="118" fill="${accent}" opacity="0.16" />
      <circle cx="320" cy="215" r="88" fill="#ffffff" opacity="0.88" />
      <text x="320" y="243" font-size="96" text-anchor="middle" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif">${emoji}</text>
      <rect x="170" y="352" width="300" height="44" rx="22" fill="#ffffff" opacity="0.85" />
      <text x="320" y="381" font-size="22" font-weight="700" fill="#1E2421" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${subtitle}</text>
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  const DEFAULT_CATEGORIES = [
    { id: "produce", name: "Produce & Fruit", emoji: "🥬", color: "#2E8B57" },
    { id: "dairy", name: "Dairy & Eggs", emoji: "🥛", color: "#2B7DE9" },
    { id: "pantry", name: "Pantry & Dry Goods", emoji: "🥫", color: "#C7771E" },
    { id: "beverages", name: "Beverages", emoji: "☕", color: "#9A3412" },
    { id: "cleaning", name: "Cleaning & Laundry", emoji: "🧽", color: "#0D9488" },
    { id: "personal", name: "Personal Care", emoji: "🧴", color: "#8B5CF6" },
    { id: "household", name: "Household & Supplies", emoji: "💡", color: "#64748B" },
    { id: "frozen", name: "Frozen", emoji: "🧊", color: "#0284C7" }
  ];

  function createSampleItems() {
    const now = Date.now();
    return [
      {
        id: "sample-milk",
        name: "Organic Whole Milk",
        categoryId: "dairy",
        defaultQty: 1,
        unit: "half gal",
        notes: "Red cap carton in fridge door",
        photoDataUrl: svgCardDataUrl("#E8F2FD", "#D3E6FB", "#2B7DE9", "🥛", "Sample Photo • Dairy"),
        isSample: true,
        createdAt: now - 60000
      },
      {
        id: "sample-apples",
        name: "Honeycrisp Apples",
        categoryId: "produce",
        defaultQty: 4,
        unit: "apples",
        notes: "Medium crisp ones",
        photoDataUrl: svgCardDataUrl("#EAF7EF", "#D4EEDF", "#2E8B57", "🍎", "Sample Photo • Produce"),
        isSample: true,
        createdAt: now - 50000
      },
      {
        id: "sample-dishsoap",
        name: "Liquid Dish Soap",
        categoryId: "cleaning",
        defaultQty: 1,
        unit: "bottle",
        notes: "Under kitchen sink",
        photoDataUrl: svgCardDataUrl("#E6F7F5", "#CCF0EC", "#0D9488", "🫧", "Sample Photo • Cleaning"),
        isSample: true,
        createdAt: now - 40000
      },
      {
        id: "sample-oliveoil",
        name: "Extra Virgin Olive Oil",
        categoryId: "pantry",
        defaultQty: 1,
        unit: "bottle",
        notes: "Dark glass 750ml bottle",
        photoDataUrl: svgCardDataUrl("#FDF3E4", "#F8E5C8", "#C7771E", "🫒", "Sample Photo • Pantry"),
        isSample: true,
        createdAt: now - 30000
      },
      {
        id: "sample-papertowels",
        name: "Paper Towels",
        categoryId: "household",
        defaultQty: 1,
        unit: "6-pack",
        notes: "Select-a-size rolls",
        photoDataUrl: svgCardDataUrl("#EFF2F6", "#E1E7EE", "#64748B", "🧻", "Sample Photo • Household"),
        isSample: true,
        createdAt: now - 20000
      },
      {
        id: "sample-coffee",
        name: "Medium Roast Coffee Beans",
        categoryId: "beverages",
        defaultQty: 1,
        unit: "bag",
        notes: "Whole bean 12 oz",
        photoDataUrl: svgCardDataUrl("#F9ECE6", "#F2D9CE", "#9A3412", "☕", "Sample Photo • Beverages"),
        isSample: true,
        createdAt: now - 10000
      }
    ];
  }

  global.SnapCartDefaults = {
    DEFAULT_CATEGORIES,
    createSampleItems,
    svgCardDataUrl
  };
})(window);

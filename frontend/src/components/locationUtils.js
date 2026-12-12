import { t } from "../i18n/index.js"

// Offline Uzbekistan location index based on the National Statistics Committee's
// 2026 district / city tables (SIAT, CC BY 4.0):
// https://siat.stat.uz/data/307/?lang=uz and https://siat.stat.uz/data/290/?lang=uz
// Searches against this index do not need a geocoder or an internet connection.
// Place names (and the "shahri" / "tumani" suffixes) are official Uzbek names and are saved
// with the job, so they stay in Uzbek in every interface language.
export const LOCATION_DATA = [
    {
        region: "Qoraqalpog‘iston Respublikasi",
        aliases: ["Karakalpakstan", "Каракалпакстан"],
        cities: ["Nukus"],
        districts: ["Amudaryo", "Beruniy", "Bo‘zatov", "Qorao‘zak", "Kegeyli", "Qo‘ng‘irot", "Qanliko‘l", "Mo‘ynoq", "Nukus", "Taxiatosh", "Taxtako‘pir", "To‘rtko‘l", "Xo‘jayli", "Chimboy", "Shumanay", "Ellikqal’a"]
    },
    {
        region: "Andijon viloyati",
        aliases: ["Andijan Region", "Андижанская область"],
        cities: ["Andijon", "Xonobod"],
        districts: ["Oltinko‘l", "Andijon", "Baliqchi", "Bo‘ston", "Buloqboshi", "Jalaquduq", "Izboskan", "Ulug‘nor", "Qo‘rg‘ontepa", "Asaka", "Marhamat", "Shahrixon", "Paxtaobod", "Xo‘jaobod"]
    },
    {
        region: "Buxoro viloyati",
        aliases: ["Bukhara Region", "Бухарская область"],
        cities: ["Buxoro", "Kogon"],
        districts: ["Olot", "Buxoro", "Vobkent", "G‘ijduvon", "Kogon", "Qorako‘l", "Qorovulbozor", "Peshku", "Romitan", "Jondor", "Shofirkon"]
    },
    {
        region: "Jizzax viloyati",
        aliases: ["Jizzakh Region", "Джизакская область"],
        cities: ["Jizzax"],
        districts: ["Arnasoy", "Baxmal", "G‘allaorol", "Sharof Rashidov", "Do‘stlik", "Zomin", "Zarbdor", "Mirzacho‘l", "Zafarobod", "Paxtakor", "Forish", "Yangiobod"]
    },
    {
        region: "Qashqadaryo viloyati",
        aliases: ["Kashkadarya Region", "Кашкадарьинская область"],
        cities: ["Qarshi", "Shahrisabz"],
        districts: ["Ko‘kdala", "G‘uzor", "Dehqonobod", "Qamashi", "Qarshi", "Koson", "Kitob", "Mirishkor", "Muborak", "Nishon", "Kasbi", "Chiroqchi", "Shahrisabz", "Yakkabog‘"]
    },
    {
        region: "Navoiy viloyati",
        aliases: ["Navoi Region", "Навоийская область"],
        cities: ["Navoiy", "Zarafshon", "G‘ozg‘on"],
        districts: ["Konimex", "Qiziltepa", "Navbahor", "Karmana", "Nurota", "Tomdi", "Uchquduq", "Xatirchi"]
    },
    {
        region: "Namangan viloyati",
        aliases: ["Namangan Region", "Наманганская область"],
        cities: ["Namangan"],
        districts: ["Mingbuloq", "Kosonsoy", "Namangan", "Norin", "Pop", "To‘raqo‘rg‘on", "Uychi", "Uchqo‘rg‘on", "Chortoq", "Chust", "Yangiqo‘rg‘on", "Davlatobod", "Yangi Namangan"]
    },
    {
        region: "Samarqand viloyati",
        aliases: ["Samarkand Region", "Самаркандская область"],
        cities: ["Samarqand", "Kattaqo‘rg‘on"],
        districts: ["Oqdaryo", "Bulung‘ur", "Jomboy", "Ishtixon", "Kattaqo‘rg‘on", "Qo‘shrabot", "Narpay", "Payariq", "Pastdarg‘om", "Paxtachi", "Samarqand", "Nurobod", "Urgut", "Tayloq"]
    },
    {
        region: "Surxondaryo viloyati",
        aliases: ["Surkhandarya Region", "Сурхандарьинская область"],
        cities: ["Termiz"],
        districts: ["Oltinsoy", "Angor", "Bandixon", "Boysun", "Muzrabot", "Denov", "Jarqo‘rg‘on", "Qumqo‘rg‘on", "Qiziriq", "Sariosiyo", "Termiz", "Uzun", "Sherobod", "Sho‘rchi"]
    },
    {
        region: "Sirdaryo viloyati",
        aliases: ["Syrdarya Region", "Сырдарьинская область"],
        cities: ["Guliston", "Shirin", "Yangiyer"],
        districts: ["Oqoltin", "Boyovut", "Sayxunobod", "Guliston", "Sardoba", "Mirzaobod", "Sirdaryo", "Xovos"]
    },
    {
        region: "Toshkent viloyati",
        aliases: ["Tashkent Region", "Ташкентская область"],
        cities: ["Nurafshon", "Olmaliq", "Angren", "Bekobod", "Chirchiq", "Ohangaron", "Yangiyo‘l"],
        districts: ["Oqqo‘rg‘on", "Ohangaron", "Bekobod", "Bo‘stonliq", "Bo‘ka", "Quyichirchiq", "Zangiota", "Yuqorichirchiq", "Qibray", "Parkent", "Piskent", "O‘rtachirchiq", "Chinoz", "Yangiyo‘l", "Toshkent"]
    },
    {
        region: "Farg‘ona viloyati",
        aliases: ["Fergana Region", "Ферганская область"],
        cities: ["Farg‘ona", "Qo‘qon", "Quvasoy", "Marg‘ilon"],
        districts: ["Oltiariq", "Qo‘shtepa", "Bog‘dod", "Buvayda", "Beshariq", "Quva", "Uchko‘prik", "Rishton", "So‘x", "Toshloq", "O‘zbekiston", "Farg‘ona", "Dang‘ara", "Furqat", "Yozyovon"]
    },
    {
        region: "Xorazm viloyati",
        aliases: ["Khorezm Region", "Хорезмская область"],
        cities: ["Urganch", "Xiva"],
        districts: ["Bog‘ot", "Gurlan", "Qo‘shko‘pir", "Urganch", "Xazorasp", "Tuproqqal’a", "Xonqa", "Xiva", "Shovot", "Yangiariq", "Yangibozor"]
    },
    {
        region: "Toshkent shahri",
        aliases: ["Tashkent City", "Tashkent", "Ташкент"],
        cities: [],
        districts: ["Uchtepa", "Bektemir", "Yunusobod", "Mirzo Ulug‘bek", "Mirobod", "Shayxontohur", "Olmazor", "Sirg‘ali", "Yakkasaroy", "Yashnobod", "Yangihayot", "Chilonzor"]
    }
]

const REGION_ALIASES = {
    "Toshkent shahri": ["Tashkent City", "Tashkent", "Ташкент"],
    "Toshkent viloyati": ["Tashkent Region", "Ташкентская область"],
    "Andijon viloyati": ["Andijan Region", "Андижанская область"],
    "Buxoro viloyati": ["Bukhara Region", "Бухарская область"],
    "Farg‘ona viloyati": ["Fergana Region", "Ферганская область"],
    "Jizzax viloyati": ["Jizzakh Region", "Джизакская область"],
    "Xorazm viloyati": ["Khorezm Region", "Хорезмская область"],
    "Namangan viloyati": ["Namangan Region", "Наманганская область"],
    "Navoiy viloyati": ["Navoi Region", "Навоийская область"],
    "Qoraqalpog‘iston Respublikasi": ["Karakalpakstan", "Каракалпакстан"],
    "Qashqadaryo viloyati": ["Kashkadarya Region", "Кашкадарьинская область"],
    "Samarqand viloyati": ["Samarkand Region", "Самаркандская область"],
    "Sirdaryo viloyati": ["Syrdarya Region", "Сырдарьинская область"],
    "Surxondaryo viloyati": ["Surkhandarya Region", "Сурхандарьинская область"]
}

const REGION_PRIORITY = [
    "Toshkent shahri", "Toshkent viloyati", "Samarqand viloyati",
    "Farg‘ona viloyati", "Andijon viloyati", "Namangan viloyati",
    "Buxoro viloyati", "Qashqadaryo viloyati", "Xorazm viloyati"
]

export const LOCATION_REGIONS = LOCATION_DATA.map((item) => ({
    name: item.region,
    aliases: REGION_ALIASES[item.region] || item.aliases || []
})).sort((a, b) => {
    const ai = REGION_PRIORITY.indexOf(a.name)
    const bi = REGION_PRIORITY.indexOf(b.name)
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.name.localeCompare(b.name, "uz")
})

const CITY_ALIASES = {
    "Nukus": ["Нукус"],
    "Andijon": ["Andijan", "Андижан"],
    "Xonobod": ["Khanabad", "Ханабад"],
    "Buxoro": ["Bukhara", "Бухара"],
    "Kogon": ["Kagan", "Каган"],
    "Jizzax": ["Jizzakh", "Джизак"],
    "Qarshi": ["Karshi", "Карши"],
    "Shahrisabz": ["Шахрисабз"],
    "Navoiy": ["Navoi", "Навои"],
    "Zarafshon": ["Zarafshan", "Зарафшан"],
    "G‘ozg‘on": ["Gazgan", "Гозгон"],
    "Namangan": ["Наманган"],
    "Samarqand": ["Samarkand", "Самарканд"],
    "Kattaqo‘rg‘on": ["Kattakurgan", "Каттакурган"],
    "Termiz": ["Termez", "Термез"],
    "Guliston": ["Gulistan", "Гулистан"],
    "Yangiyer": ["Янгиер"],
    "Nurafshon": ["Nurafshan", "Нурафшон"],
    "Olmaliq": ["Almalyk", "Алмалык"],
    "Angren": ["Ангрен"],
    "Bekobod": ["Bekabad", "Бекабад"],
    "Chirchiq": ["Chirchik", "Чирчик"],
    "Ohangaron": ["Ahangaran", "Охангарон"],
    "Yangiyo‘l": ["Yangiyul", "Янгиюль"],
    "Farg‘ona": ["Fergana", "Фергана"],
    "Qo‘qon": ["Kokand", "Коканд"],
    "Quvasoy": ["Kuvasay", "Кувасай"],
    "Marg‘ilon": ["Margilan", "Маргилан"],
    "Urganch": ["Urgench", "Ургенч"],
    "Xiva": ["Khiva", "Хива"],
    "Shirin": ["Ширин"]
}

const DISTRICT_ALIASES = {
    "Yunusobod": ["Yunusabad", "Юнусабад"],
    "Chilonzor": ["Chilanzar", "Чиланзар"],
    "Olmazor": ["Almazar", "Алмазар"],
    "Mirzo Ulug‘bek": ["Mirzo Ulugbek", "Мирзо Улугбек"],
    "Shayxontohur": ["Shayxontoxur", "Шайхантахур"],
    "Yakkasaroy": ["Yakkasaray", "Яккасарай"],
    "Uchtepa": ["Учтепа"],
    "Bektemir": ["Бектемир"],
    "Yashnobod": ["Яшнабад"],
    "Yangihayot": ["Янгиҳаёт"],
    "Shahrixon": ["Shaxrixon", "Шахрихан"],
    "G‘allaorol": ["Gallaorol", "Галлаорол"],
    "G‘ijduvon": ["Gijduvan", "Гиждуван"],
    "Qo‘ng‘irot": ["Kungrad", "Qo'ngirot", "Қўнғирот"],
    "Mo‘ynoq": ["Muynak", "Муйнак"],
    "Ellikqal’a": ["Ellikkala", "Элликкала"],
    "Mirzacho‘l": ["Mirzachul", "Мирзачўл"],
    "G‘uzor": ["Guzor", "Гузар"],
    "Qo‘shrabot": ["Koshrabad", "Qushrabot"],
    "O‘rtachirchiq": ["Ortachirchiq", "Уртачирчик"],
    "Quyichirchiq": ["Quyichirchiq", "Куйичирчик"],
    "Yuqorichirchiq": ["Yuqorichirchiq", "Юкоричирчик"],
    "Qo‘shko‘pir": ["Qushkupir", "Кушкупир"],
    "Tuproqqal’a": ["Tuproqqala", "Тупроккалъа"],
    "To‘raqo‘rg‘on": ["Turaqurgan", "Туракурган"],
    "Uchqo‘rg‘on": ["Uchqurgan", "Учкургон"],
    "Yangiqo‘rg‘on": ["Yangikurgan", "Янгикурган"],
    "Davlatobod": ["Давлатобод"],
    "Yangi Namangan": ["Yangi Namangan tumani", "Янги Наманган"],
    "Oltinko‘l": ["Altinkul", "Олтинкуль"],
    "Qo‘rg‘ontepa": ["Kurgantepa", "Кургантепа"],
    "Marhamat": ["Markhamat", "Мархамат"],
    "Do‘stlik": ["Dustlik", "Дустлик"],
    "Bo‘stonliq": ["Bostanlyk", "Бостанлык"],
    "Bo‘ka": ["Buka", "Бука"],
    "Qorovulbozor": ["Karavulbazar", "Караулбазар"],
    "Qorako‘l": ["Karakul", "Каракуль"]
}

const withSuffix = (name, suffix) => `${name} ${suffix}`

function makeOption(name, region, kind, aliases = []) {
    const suffix = kind === "Shahar" ? "shahri" : kind === "Tuman" ? "tumani" : ""
    const primary = withSuffix(name, suffix).trim()
    const regionName = region || (kind === "Viloyat" ? name : "")
    const context = kind === "Viloyat" ? "" : regionName
    const label = context ? `${primary}, ${context}` : primary
    return {
        name: primary,
        label,
        primary,
        context,
        region: regionName,
        kind,
        aliases: [...new Set([name, primary, ...aliases])]
    }
}

export const LOCATIONS = [
    ...LOCATION_DATA.map((item) => makeOption(item.region, "", "Viloyat", item.aliases || [])),
    ...LOCATION_DATA.flatMap((item) => [
        ...item.cities.map((city) => makeOption(city, item.region, "Shahar", CITY_ALIASES[city] || [])),
        ...item.districts.map((district) => makeOption(district, item.region, "Tuman", DISTRICT_ALIASES[district] || []))
    ])
]

export const LOCAL_LOCATION_OPTIONS = LOCATIONS.map((item) => ({
    label: item.label,
    primary: item.primary,
    context: item.context,
    region: item.region,
    kind: item.kind,
    aliases: item.aliases,
    coordinates: null
}))

const CYRILLIC_TO_LATIN = {
    "а": "a", "б": "b", "в": "v", "г": "g", "ғ": "g", "д": "d", "е": "e", "ё": "yo",
    "ж": "j", "з": "z", "и": "i", "й": "y", "к": "k", "қ": "q", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ў": "o",
    "ф": "f", "х": "x", "ҳ": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch",
    "ъ": "", "ь": "", "ы": "i", "э": "e", "ю": "yu", "я": "ya"
}

export function normalizeLocation(value) {
    return String(value || "")
        .toLocaleLowerCase()
        .replace(/[а-яёғқўҳцчшщъыэюяь]/g, (letter) => CYRILLIC_TO_LATIN[letter] ?? letter)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[‘’'ʻʼ\u02bc`]/g, "")
        .replace(/[–—-]/g, " ")
        .replace(/[^a-z0-9 ]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

const searchableText = (item) => normalizeLocation([
    item.name,
    item.primary,
    item.label,
    item.region,
    ...(REGION_ALIASES[item.region] || []),
    ...(item.aliases || [])
].join(" "))

export function searchLocalLocations(query, selectedRegion = "", limit = 12) {
    const normalizedQuery = normalizeLocation(query)
    const normalizedRegion = normalizeLocation(selectedRegion)
    const tokens = normalizedQuery.split(" ").filter(Boolean)
    const source = LOCAL_LOCATION_OPTIONS.filter((item) =>
        !normalizedRegion || normalizeLocation(item.region || item.name) === normalizedRegion ||
        normalizeLocation(item.region || "").includes(normalizedRegion)
    )

    if (!tokens.length) {
        const popularOrder = [
            "Toshkent shahri", "Toshkent viloyati", "Samarqand viloyati",
            "Farg‘ona viloyati", "Andijon viloyati", "Namangan viloyati",
            "Buxoro viloyati", "Qashqadaryo viloyati", "Xorazm viloyati"
        ]
        const priority = new Map(popularOrder.map((name, index) => [normalizeLocation(name), index]))
        return source.sort((a, b) =>
            Number(a.kind !== "Viloyat") - Number(b.kind !== "Viloyat") ||
            (priority.get(normalizeLocation(a.region || a.name)) ?? 99) -
            (priority.get(normalizeLocation(b.region || b.name)) ?? 99) ||
            a.label.localeCompare(b.label, "uz")
        ).slice(0, limit)
    }

    const matches = []
    for (const item of source) {
        const text = searchableText(item)
        if (!tokens.every((token) => text.includes(token))) continue

        const primary = normalizeLocation(item.primary)
        const label = normalizeLocation(item.label)
        let score = 5
        if (primary === normalizedQuery || label === normalizedQuery) score = 0
        else if (primary.startsWith(normalizedQuery)) score = 1
        else if (label.startsWith(normalizedQuery)) score = 2
        else if (primary.includes(normalizedQuery)) score = 3
        else if (label.includes(normalizedQuery)) score = 4
        matches.push({ item, score })
    }

    matches.sort((a, b) => a.score - b.score || a.item.label.localeCompare(b.item.label, "uz"))
    return matches.slice(0, limit).map((match) => match.item)
}

export function locationTerms(value) {
    const query = normalizeLocation(value)
    if (!query) return []

    const candidates = LOCATIONS.map((item) => ({
        item,
        aliases: [...(item.aliases || []), ...(REGION_ALIASES[item.region] || [])]
    }))
    const exactMatch = candidates.find(({ item, aliases }) =>
        normalizeLocation(item.name) === query ||
        aliases.some((alias) => normalizeLocation(alias) === query)
    )
    const match = exactMatch || candidates.find(({ aliases }) =>
        aliases.some((alias) => normalizeLocation(alias).startsWith(query))
    )?.item

    if (!match) return [query]
    const canonicalRegion = match.region || (match.kind === "Viloyat" ? match.name : "")
    return [...new Set([
        match.name,
        match.primary,
        match.label,
        ...(match.aliases || []),
        canonicalRegion,
        ...(REGION_ALIASES[canonicalRegion] || [])
    ].filter(Boolean).map(normalizeLocation))]
}

export function matchesLocationQuery(location, query) {
    const target = normalizeLocation(location)
    if (!target) return false
    const parts = String(query || "").split(/[,;|]/).map((part) => part.trim()).filter(Boolean)
    if (!parts.length) return true
    return parts.every((part) => locationTerms(part).some((term) => term && target.includes(term)))
}

// `kind` values ("Viloyat", "Tuman", "Bino / manzil", ...) are machine values: the code and the
// server compare them. Only the label shown next to a suggestion is translated; unknown kinds
// (for example ones the server already translated) are shown as they are.
export function locationKindLabel(kind) {
    const labels = {
        "Viloyat": t("create.location.kind.region"),
        "Shahar": t("create.location.kind.city"),
        "Tuman": t("create.location.kind.district"),
        "Bino / manzil": t("create.location.kind.building"),
        "Ko‘cha": t("create.location.kind.street"),
        "Mahalla / hudud": t("create.location.kind.locality"),
        "Tuman / hudud": t("create.location.kind.area"),
        "Mo‘ljal": t("create.location.kind.landmark"),
        "Joy": t("create.location.kind.place")
    }
    return labels[kind] || kind
}

export function parsePhotonLocationResults(payload) {
    const features = Array.isArray(payload?.features) ? payload.features : []
    const results = []
    const seen = new Set()

    for (const feature of features) {
        const properties = feature?.properties && typeof feature.properties === "object" ? feature.properties : {}
        const name = String(properties.name || "").trim()
        const street = String(properties.street || "").trim()
        const house = String(properties.housenumber || "").trim()
        const primary = name || [street, house].filter(Boolean).join(" ") || house || String(properties.city || properties.district || "").trim()
        if (!primary) continue

        const context = []
        const candidates = [
            street && street.toLocaleLowerCase() !== primary.toLocaleLowerCase() ? [street, house].filter(Boolean).join(" ") : "",
            properties.neighbourhood, properties.suburb, properties.city_district, properties.postcode,
            properties.district, properties.city, properties.county, properties.state
        ]
        for (const candidate of candidates) {
            const part = String(candidate || "").trim()
            if (part && part.toLocaleLowerCase() !== primary.toLocaleLowerCase() &&
                !context.some((item) => item.toLocaleLowerCase() === part.toLocaleLowerCase())) context.push(part)
        }

        const layer = String(properties.type || "").toLowerCase()
        const osmKey = String(properties.osm_key || "").toLowerCase()
        const layerKinds = { house:"Bino / manzil", street:"Ko‘cha", locality:"Mahalla / hudud", district:"Tuman", city:"Shahar", county:"Tuman / hudud", state:"Viloyat" }
        const poiKeys = ["amenity", "tourism", "historic", "leisure", "shop", "healthcare", "office", "craft", "sport", "club", "public_transport", "railway", "aeroway", "natural", "man_made"]
        const kind = layerKinds[layer] || (osmKey === "building" ? "Bino / manzil" : osmKey === "highway" ? "Ko‘cha" : poiKeys.includes(osmKey) ? "Mo‘ljal" : "Joy")

        const rawCoordinates = feature?.geometry?.coordinates
        let coordinates = null
        if (Array.isArray(rawCoordinates) && rawCoordinates.length >= 2) {
            const longitude = Number(rawCoordinates[0])
            const latitude = Number(rawCoordinates[1])
            if (Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180) coordinates = [longitude, latitude]
        }

        const label = [primary, ...context].join(", ")
        const key = normalizeLocation(label)
        if (!key || seen.has(key)) continue
        seen.add(key)
        results.push({ label, primary, context: context.join(", "), kind, coordinates })
        if (results.length >= 20) break
    }
    return results
}
export const LOCATION_REGIONS = [
    { name: "Toshkent shahri", aliases: ["Tashkent City", "Ташкент"] },
    { name: "Toshkent viloyati", aliases: ["Tashkent Region", "Ташкентская область"] },
    { name: "Andijon viloyati", aliases: ["Andijan Region", "Андижанская область"] },
    { name: "Buxoro viloyati", aliases: ["Bukhara Region", "Бухарская область"] },
    { name: "Farg‘ona viloyati", aliases: ["Fergana Region", "Ферганская область"] },
    { name: "Jizzax viloyati", aliases: ["Jizzakh Region", "Джизакская область"] },
    { name: "Xorazm viloyati", aliases: ["Khorezm Region", "Хорезмская область"] },
    { name: "Namangan viloyati", aliases: ["Namangan Region", "Наманганская область"] },
    { name: "Navoiy viloyati", aliases: ["Navoi Region", "Навоийская область"] },
    { name: "Qoraqalpog‘iston Respublikasi", aliases: ["Karakalpakstan", "Каракалпакстан"] },
    { name: "Qashqadaryo viloyati", aliases: ["Kashkadarya Region", "Кашкадарьинская область"] },
    { name: "Samarqand viloyati", aliases: ["Samarkand Region", "Самаркандская область"] },
    { name: "Sirdaryo viloyati", aliases: ["Syrdarya Region", "Сырдарьинская область"] },
    { name: "Surxondaryo viloyati", aliases: ["Surkhandarya Region", "Сурхандарьинская область"] }
]

export const LOCATIONS = [
    { name: "Toshkent shahri", aliases: ["Tashkent", "Ташкент", "Toshkent City"] },
    { name: "Toshkent viloyati", aliases: ["Tashkent Region", "Ташкентская область"] },
    { name: "Andijon", aliases: ["Andijan", "Андижан"] },
    { name: "Andijon viloyati", aliases: ["Andijan Region", "Андижанская область"] },
    { name: "Buxoro", aliases: ["Bukhara", "Бухара"] },
    { name: "Buxoro viloyati", aliases: ["Bukhara Region", "Бухарская область"] },
    { name: "Farg‘ona", aliases: ["Fergana", "Фергана"] },
    { name: "Farg‘ona viloyati", aliases: ["Fergana Region", "Ферганская область"] },
    { name: "Jizzax", aliases: ["Jizzakh", "Джизак"] },
    { name: "Jizzax viloyati", aliases: ["Jizzakh Region", "Джизакская область"] },
    { name: "Xiva", aliases: ["Khiva", "Хива"] },
    { name: "Xorazm viloyati", aliases: ["Khorezm", "Хорезмская область"] },
    { name: "Namangan", aliases: ["Наманган"] },
    { name: "Namangan viloyati", aliases: ["Namangan Region", "Наманганская область"] },
    { name: "Navoiy", aliases: ["Navoi", "Навои"] },
    { name: "Navoiy viloyati", aliases: ["Navoi Region", "Навоийская область"] },
    { name: "Nukus", aliases: ["Нукус"] },
    { name: "Qoraqalpog‘iston Respublikasi", aliases: ["Karakalpakstan", "Каракалпакстан"] },
    { name: "Qarshi", aliases: ["Karshi", "Карши"] },
    { name: "Qashqadaryo viloyati", aliases: ["Kashkadarya", "Кашкадарьинская область"] },
    { name: "Samarqand", aliases: ["Samarkand", "Самарканд"] },
    { name: "Samarqand viloyati", aliases: ["Samarkand Region", "Самаркандская область"] },
    { name: "Guliston", aliases: ["Gulistan", "Гулистан"] },
    { name: "Sirdaryo viloyati", aliases: ["Syrdarya", "Сырдарьинская область"] },
    { name: "Termiz", aliases: ["Termez", "Термез"] },
    { name: "Surxondaryo viloyati", aliases: ["Surkhandarya", "Сурхандарьинская область"] },
    { name: "Urganch", aliases: ["Urgench", "Ургенч"] }
]

export function normalizeLocation(value) {
    return String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase()
        .replace(/[‘’'\u02bc`]/g, "")
        .replace(/[–—-]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

export function locationTerms(value) {
    const query = normalizeLocation(value)
    if (!query) return []
    const match = LOCATIONS.find((item) =>
        normalizeLocation(item.name) === query ||
        item.aliases.some((alias) => normalizeLocation(alias) === query)
    )
    return match ? [match.name, ...match.aliases].map(normalizeLocation) : [query]
}

export function matchesLocationQuery(location, query) {
    const target = normalizeLocation(location)
    if (!target) return false
    const parts = String(query || "").split(/[,;|]/).map((part) => part.trim()).filter(Boolean)
    if (!parts.length) return true
    return parts.every((part) => locationTerms(part).some((term) => term && target.includes(term)))
}

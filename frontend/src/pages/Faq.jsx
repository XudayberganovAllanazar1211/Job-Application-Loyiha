import { Link } from "react-router-dom"

const sections = [
    {
        title: "Umumiy",
        items: [
            {
                q: "FinJob nima?",
                a: "FinJob — ish beruvchilar va xizmat ko‘rsatuvchilarni bir joyga jamlaydigan platforma. Ish e’lon qilasiz, takliflar olasiz, ijrochi bilan suhbatlashasiz va to‘lovni platforma orqali xavfsiz amalga oshirasiz."
            },
            {
                q: "Ro‘yxatdan o‘tish pullikmi?",
                a: "Yo‘q. Akkaunt yaratish bepul. Elektron pochta orqali tasdiqlash kodi bilan yoki Google akkauntingiz orqali ro‘yxatdan o‘tishingiz mumkin."
            },
            {
                q: "Parolimni unutdim. Nima qilay?",
                a: "Kirish sahifasidagi “Parolni unutdingizmi?” havolasini bosing. Elektron pochtangizga yuborilgan kod orqali yangi parol o‘rnatasiz."
            }
        ]
    },
    {
        title: "Ishlar va takliflar",
        items: [
            {
                q: "Qanday qilib ish e’lon qilaman?",
                a: "Yuqoridagi “Ish yaratish” tugmasini bosing, ish nomi, tavsifi, narxi, joylashuvi va xizmat turini kiriting. E’longa 5 tagacha rasm qo‘shishingiz va muddatni belgilashingiz mumkin."
            },
            {
                q: "Ishga qanday taklif yuboraman?",
                a: "“Ishlar” bo‘limida kerakli ishni tanlang va taklif yuboring: o‘z narxingiz, muddatingiz va qisqa izoh bilan. Ish egasi takliflarni ko‘rib chiqib, birini qabul qiladi."
            },
            {
                q: "E’lonimni keyin o‘zgartira olamanmi?",
                a: "Ha. Faol holatdagi o‘z e’loningizni “Tahrirlash” orqali yangilashingiz mumkin. Tahrirlangan e’lonlarda bu haqda belgi ko‘rinadi."
            },
            {
                q: "Ish muddati o‘tib ketsa nima bo‘ladi?",
                a: "Muddat yaqinlashganda sizga eslatma keladi. Muddat tugagan e’lon “muddati o‘tgan” deb belgilanadi va yangi takliflar qabul qilinmaydi."
            }
        ]
    },
    {
        title: "To‘lovlar va hamyon",
        items: [
            {
                q: "To‘lov qanday ishlaydi?",
                a: "Ish egasi to‘lovni FinJob hamyonidagi balansdan amalga oshiradi. Pul ish bajarilguncha platformada ushlab turiladi (escrow) va ish yakunlangach ijrochiga o‘tkaziladi."
            },
            {
                q: "Komissiya bormi?",
                a: "Ha, ish yakunlanib to‘lov ijrochiga o‘tkazilayotganda platforma komissiyasi ushlab qolinadi. Hamyonni to‘ldirishda komissiya olinmaydi."
            },
            {
                q: "Ish bajarilmasa pulim qaytadimi?",
                a: "To‘lov ushlab turilgan holatda muammo yuzaga kelsa, shikoyat yuboring. Administrator vaziyatni ko‘rib chiqadi va zarur bo‘lsa to‘lovni qaytaradi."
            },
            {
                q: "Tranzaksiyalar tarixini qayerdan ko‘raman?",
                a: "Profil sahifasidagi hamyon bo‘limida va “To‘lovlar” sahifasida barcha to‘lov va tranzaksiyalaringiz ko‘rinadi."
            }
        ]
    },
    {
        title: "Xavfsizlik va qoidalar",
        items: [
            {
                q: "Foydalanuvchi qoidani buzsa nima qilaman?",
                a: "Ish yoki suhbatdagi “Report” tugmasi orqali shikoyat yuboring. Imkon qadar dalillarni saqlang. Administratorlar har bir shikoyatni ko‘rib chiqadi."
            },
            {
                q: "Akkauntimga cheklov qo‘yildi. Qanday e’tiroz bildiraman?",
                a: "Hisob menyusidagi “Appeals” bo‘limida sizga qo‘yilgan cheklovlarni ko‘rasiz va qarorga o‘z fikringizni yuborishingiz mumkin."
            },
            {
                q: "Reyting qanday hisoblanadi?",
                a: "Ish yakunlangach, ikkala tomon ham bir-birini baholaydi. O‘rtacha baho profilingizda va “Reyting” sahifasida ko‘rinadi. Soxta yoki qasddan past baho qo‘yish qoidalarga zid."
            }
        ]
    }
]

export default function Faq() {
    return (
        <div className="legal-page">
            <div className="legal-shell">
                <div className="legal-top">
                    <Link className="legal-brand" to="/">FinJob</Link>
                    <Link className="link" to="/">Bosh sahifaga qaytish</Link>
                </div>
                <article className="legal-card faq-card">
                    <span className="legal-eyebrow">FINJOB / YORDAM</span>
                    <h1>Ko‘p so‘raladigan savollar</h1>
                    <p className="faq-intro">FinJobdan foydalanish bo‘yicha eng ko‘p beriladigan savollarga javoblar.</p>

                    {sections.map((section) => (
                        <section key={section.title} className="faq-section">
                            <h2>{section.title}</h2>
                            {section.items.map((item) => (
                                <details key={item.q} className="faq-item">
                                    <summary>{item.q}</summary>
                                    <p>{item.a}</p>
                                </details>
                            ))}
                        </section>
                    ))}

                    <div className="legal-note">
                        Javob topa olmadingizmi? <Link className="link" to="/community-rules">Hamjamiyat qoidalari</Link>,{" "}
                        <Link className="link" to="/terms">foydalanish shartlari</Link> va{" "}
                        <Link className="link" to="/privacy">maxfiylik siyosati</Link> bilan tanishing.
                    </div>
                </article>
            </div>
        </div>
    )
}

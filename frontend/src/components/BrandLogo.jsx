import logoMark from "../assets/logo-mark.png"

// The FinJob mark. Decorative: every place that shows it also shows the "FinJob" name.
export default function BrandLogo({ size = 40 }) {
    return <img className="brand-logo" src={logoMark} alt="" width={size} height={size} decoding="async" />
}

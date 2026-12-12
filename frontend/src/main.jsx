import React from "react"
import ReactDOM from "react-dom/client"
import { BrowserRouter } from "react-router-dom"
import App from "./App.jsx"
import I18nProvider from "./i18n/I18nProvider.jsx"
import Snowfall from "./components/Snowfall.jsx"
import "./newYear.js"
import "./index.css"

const savedTheme = localStorage.getItem("finjob-theme") || "light"
document.documentElement.dataset.theme = savedTheme

ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
        <I18nProvider>
            <BrowserRouter>
                <App />
            </BrowserRouter>
        </I18nProvider>
        <Snowfall />
    </React.StrictMode>
)
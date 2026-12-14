import { test } from "node:test"
import assert from "node:assert/strict"
import { looksLikeCardNumber, validateWithdrawal, withdrawalStatusKey } from "./withdrawals.js"
import { t } from "../i18n/index.js"

test("full card numbers are recognised, phone numbers and short references are not", () => {
    assert.equal(looksLikeCardNumber("8600 1234 5678 9012"), true)
    assert.equal(looksLikeCardNumber("card 8600-1234-5678-9012 please"), true)
    assert.equal(looksLikeCardNumber("4111111111111111"), true)
    assert.equal(looksLikeCardNumber("Payme +998 90 123 45 67"), false)
    assert.equal(looksLikeCardNumber("card ending 9012"), false)
    assert.equal(looksLikeCardNumber(""), false)
})

test("withdrawal checks match the server rules", () => {
    assert.equal(validateWithdrawal({ amount: "", balance: 100 }), "profile.wallet.invalidAmount")
    assert.equal(validateWithdrawal({ amount: -5, balance: 100 }), "profile.wallet.invalidAmount")
    assert.equal(validateWithdrawal({ amount: 101, balance: 100 }), "profile.wallet.notEnough")
    assert.equal(validateWithdrawal({ amount: 50, balance: 100, note: "x".repeat(301) }), "profile.withdrawals.noteTooLong")
    assert.equal(validateWithdrawal({ amount: 50, balance: 100, note: "8600 1234 5678 9012" }), "profile.withdrawals.noCardNumbers")
    assert.equal(validateWithdrawal({ amount: 50, balance: 100, pendingCount: 3 }), "profile.withdrawals.tooManyPending")
    assert.equal(validateWithdrawal({ amount: 50, balance: 100, note: "Payme +998 90 123 45 67" }), "")
})

test("every status has a label in every language", () => {
    for (const status of ["pending", "paid", "rejected", "cancelled", "unknown"]) {
        const key = withdrawalStatusKey(status)
        assert.notEqual(t(key), key, status)
    }
})

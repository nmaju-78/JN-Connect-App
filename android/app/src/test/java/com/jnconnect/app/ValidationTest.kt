package com.jnconnect.app

import com.jnconnect.app.util.ScryptPin
import com.jnconnect.app.util.Validation
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ValidationTest {
    @Test
    fun deriveAccountNumber_matchesWebImplementation() {
        assertEquals("8130169129", Validation.deriveAccountNumber("user_123"))
        assertEquals("8182080070", Validation.deriveAccountNumber("abcdefGHIJ1234567890xyz"))
        assertEquals("8166050410", Validation.deriveAccountNumber("uid_min_int_test_9999"))
    }

    @Test
    fun normalizeNigerianPhone_handlesLocalAndInternationalFormats() {
        assertEquals("08031234567", Validation.normalizeNigerianPhone("0803 123 4567"))
        assertEquals("08031234567", Validation.normalizeNigerianPhone("+2348031234567"))
        assertEquals("08031234567", Validation.normalizeNigerianPhone("8031234567"))
        assertNull(Validation.normalizeNigerianPhone("12345"))
    }

    @Test
    fun validateAmount_enforcesZeroAndBalanceBounds() {
        assertNotNull(Validation.validateAmount(0.0, 5000.0))
        assertNotNull(Validation.validateAmount(6000.0, 5000.0))
        assertNull(Validation.validateAmount(1500.0, 5000.0))
    }

    @Test
    fun formatToE164_supportsNigeriaDefaultAndOtherCountries() {
        assertEquals("+2348031234567", Validation.formatToE164("+234", "0803 123 4567"))
        assertEquals("+2348031234567", Validation.formatToE164("+234", "8031234567"))
        assertEquals("+2348031234567", Validation.formatToE164("+234", "+2348031234567"))
        assertEquals("+447911123456", Validation.formatToE164("+44", "07911 123456"))
        assertEquals("+14155552671", Validation.formatToE164("+1", "415 555 2671"))
        assertNull(Validation.formatToE164("+234", "12345"))
    }

    @Test
    fun validateEmailAndPassword_rejectWeakOrInvalidInputs() {
        assertNull(Validation.validateEmail("member@jnconnect.app"))
        assertNotNull(Validation.validateEmail("not-an-email"))
        assertNull(Validation.validatePassword("Connect2026"))
        assertNotNull(Validation.validatePassword("short1"))
        assertNotNull(Validation.validatePassword("onlyletters"))
    }

    @Test
    fun scryptPin_matchesNodeScryptVectorAndRoundTrips() {
        val nodeHash = "scrypt\$abcdef0123456789abcdef0123456789\$35d5eec2fe550b9f712969686d680af2c3a1c7171b451b037f62b48e181c582f4c64ed4f2ccc65812c72bae6152efc3b2082ced12f67bf7d0fdaa5e5c32f16fd"
        assertTrue(ScryptPin.verify("1234", nodeHash))
        assertFalse(ScryptPin.verify("4321", nodeHash))
        val generated = ScryptPin.hash("2580")
        assertTrue(ScryptPin.isValidStoredHash(generated))
        assertTrue(ScryptPin.verify("2580", generated))
        assertFalse(ScryptPin.verify("0000", generated))
    }
}

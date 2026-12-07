package com.jnconnect.app

import com.jnconnect.app.util.Validation
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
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
}

package com.jnconnect.app.data

import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.jnconnect.app.BuildConfig

object JnFirebase {
    val auth: FirebaseAuth by lazy { FirebaseAuth.getInstance() }

    // Explicitly targets the existing named Firestore database used by the web app
    val db: FirebaseFirestore by lazy {
        FirebaseFirestore.getInstance(
            FirebaseApp.getInstance(),
            BuildConfig.FIRESTORE_DATABASE_ID
        )
    }
}

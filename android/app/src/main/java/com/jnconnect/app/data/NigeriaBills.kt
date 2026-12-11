package com.jnconnect.app.data

data class TelecomNetworkInfo(
    val id: String,
    val label: String
)

data class DataPlanOption(
    val id: String,
    val network: String,
    val name: String,
    val dataAllowance: String,
    val validity: String,
    val price: Double
)

data class ElectricityDisco(
    val code: String,
    val name: String,
    val region: String
)

data class CablePackageOption(
    val id: String,
    val provider: String,
    val name: String,
    val price: Double
)

data class NigerianBankOption(
    val name: String,
    val code: String
)

object NigeriaBills {
    val TELECOM_NETWORKS = listOf(
        TelecomNetworkInfo("MTN", "MTN Nigeria"),
        TelecomNetworkInfo("Airtel", "Airtel NG"),
        TelecomNetworkInfo("Glo", "Glo Mobile"),
        TelecomNetworkInfo("9mobile", "9mobile")
    )

    val DATA_PLANS = listOf(
        DataPlanOption("mtn_1gb_1d", "MTN", "MTN 1GB Daily", "1 GB", "1 Day", 500.0),
        DataPlanOption("mtn_2_5gb_2d", "MTN", "MTN 2.5GB 2-Day", "2.5 GB", "2 Days", 900.0),
        DataPlanOption("mtn_6gb_7d", "MTN", "MTN 6GB Weekly", "6 GB", "7 Days", 2500.0),
        DataPlanOption("mtn_15gb_30d", "MTN", "MTN 15GB Monthly", "15 GB", "30 Days", 5500.0),
        DataPlanOption("mtn_40gb_30d", "MTN", "MTN 40GB Monthly", "40 GB", "30 Days", 11000.0),
        DataPlanOption("airtel_1gb_1d", "Airtel", "Airtel 1GB Daily", "1 GB", "1 Day", 500.0),
        DataPlanOption("airtel_3gb_7d", "Airtel", "Airtel 3GB Weekly", "3 GB", "7 Days", 1500.0),
        DataPlanOption("airtel_10gb_30d", "Airtel", "Airtel 10GB Monthly", "10 GB", "30 Days", 4000.0),
        DataPlanOption("airtel_25gb_30d", "Airtel", "Airtel 25GB Monthly", "25 GB", "30 Days", 8000.0),
        DataPlanOption("glo_1_5gb_7d", "Glo", "Glo 1.5GB Weekly", "1.5 GB", "7 Days", 500.0),
        DataPlanOption("glo_7gb_7d", "Glo", "Glo 7GB Weekly", "7 GB", "7 Days", 2000.0),
        DataPlanOption("glo_18gb_30d", "Glo", "Glo 18GB Monthly", "18 GB", "30 Days", 5000.0),
        DataPlanOption("glo_50gb_30d", "Glo", "Glo 50GB Mega", "50 GB", "30 Days", 10000.0),
        DataPlanOption("9mobile_1gb_1d", "9mobile", "9mobile 1GB Daily", "1 GB", "1 Day", 450.0),
        DataPlanOption("9mobile_4_5gb_30d", "9mobile", "9mobile 4.5GB Monthly", "4.5 GB", "30 Days", 2000.0),
        DataPlanOption("9mobile_15gb_30d", "9mobile", "9mobile 15GB Monthly", "15 GB", "30 Days", 5000.0)
    )

    val ELECTRICITY_DISCOS = listOf(
        ElectricityDisco("IKEDC", "Ikeja Electric (IKEDC)", "Lagos Mainland"),
        ElectricityDisco("EKEDC", "Eko Electric (EKEDC)", "Lagos Island & South"),
        ElectricityDisco("AEDC", "Abuja Electric (AEDC)", "FCT Abuja, Kogi, Niger, Nasarawa"),
        ElectricityDisco("IBEDC", "Ibadan Electric (IBEDC)", "Oyo, Ogun, Osun, Kwara"),
        ElectricityDisco("PHEDC", "Port Harcourt Electric (PHEDC)", "Rivers, Bayelsa, Akwa Ibom"),
        ElectricityDisco("EEDC", "Enugu Electric (EEDC)", "Enugu, Anambra, Imo, Abia"),
        ElectricityDisco("KEDCO", "Kano Electric (KEDCO)", "Kano, Katsina, Jigawa")
    )

    val CABLE_PROVIDERS = listOf("DStv", "GOtv", "StarTimes")

    val CABLE_PACKAGES = listOf(
        CablePackageOption("dstv_padi", "DStv", "DStv Padi", 3600.0),
        CablePackageOption("dstv_yanga", "DStv", "DStv Yanga", 5100.0),
        CablePackageOption("dstv_confam", "DStv", "DStv Confam", 9300.0),
        CablePackageOption("dstv_compact", "DStv", "DStv Compact", 15700.0),
        CablePackageOption("dstv_compact_plus", "DStv", "DStv Compact Plus", 25000.0),
        CablePackageOption("dstv_premium", "DStv", "DStv Premium", 37000.0),
        CablePackageOption("gotv_smallie", "GOtv", "GOtv Smallie", 1575.0),
        CablePackageOption("gotv_jinja", "GOtv", "GOtv Jinja", 3300.0),
        CablePackageOption("gotv_jolli", "GOtv", "GOtv Jolli", 4850.0),
        CablePackageOption("gotv_max", "GOtv", "GOtv Max", 7200.0),
        CablePackageOption("gotv_supa_plus", "GOtv", "GOtv Supa Plus", 15700.0),
        CablePackageOption("startimes_nova", "StarTimes", "StarTimes Nova", 1900.0),
        CablePackageOption("startimes_basic", "StarTimes", "StarTimes Basic", 3700.0),
        CablePackageOption("startimes_smart", "StarTimes", "StarTimes Smart", 4700.0),
        CablePackageOption("startimes_classic", "StarTimes", "StarTimes Classic", 5500.0),
        CablePackageOption("startimes_super", "StarTimes", "StarTimes Super", 9000.0)
    )

    val NIGERIAN_BANK_OPTIONS = listOf(
        NigerianBankOption("Access Bank", "044"),
        NigerianBankOption("GTBank (Guaranty Trust)", "058"),
        NigerianBankOption("Zenith Bank", "057"),
        NigerianBankOption("First Bank of Nigeria", "011"),
        NigerianBankOption("UBA (United Bank for Africa)", "033"),
        NigerianBankOption("OPay Digital Services", "999992"),
        NigerianBankOption("PalmPay", "999991"),
        NigerianBankOption("Moniepoint MFB", "50515"),
        NigerianBankOption("Kuda Microfinance Bank", "50211"),
        NigerianBankOption("Fidelity Bank", "070"),
        NigerianBankOption("First City Monument Bank (FCMB)", "214"),
        NigerianBankOption("Polaris Bank", "076"),
        NigerianBankOption("Stanbic IBTC Bank", "221"),
        NigerianBankOption("Sterling Bank", "232"),
        NigerianBankOption("Union Bank of Nigeria", "032"),
        NigerianBankOption("Unity Bank", "215"),
        NigerianBankOption("Wema Bank", "035"),
        NigerianBankOption("Providus Bank", "101"),
        NigerianBankOption("Ecobank Nigeria", "050"),
        NigerianBankOption("Keystone Bank", "082"),
        NigerianBankOption("Jaiz Bank", "301")
    )

    val NIGERIAN_BANKS = NIGERIAN_BANK_OPTIONS.map { it.name }
}

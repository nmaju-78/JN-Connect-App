export type TelecomNetwork = 'MTN' | 'Airtel' | 'Glo' | '9mobile';

export interface DataPlanOption {
  id: string;
  network: TelecomNetwork;
  name: string;
  dataAllowance: string;
  validity: string;
  price: number;
  vtpassVariation: string;
}

export interface ElectricityDisco {
  code: 'IKEDC' | 'EKEDC' | 'AEDC' | 'IBEDC' | 'PHEDC' | 'EEDC' | 'KEDCO';
  name: string;
  region: string;
  vtpassServiceId: string;
}

export type CableProvider = 'DStv' | 'GOtv' | 'StarTimes';

export interface CablePackageOption {
  id: string;
  provider: CableProvider;
  name: string;
  price: number;
  vtpassVariation: string;
}

export const TELECOM_NETWORKS: Array<{
  id: TelecomNetwork;
  label: string;
  accent: string;
  vtpassAirtimeId: string;
  vtpassDataId: string;
}> = [
  { id: 'MTN', label: 'MTN Nigeria', accent: 'bg-amber-400 text-slate-950', vtpassAirtimeId: 'mtn', vtpassDataId: 'mtn-data' },
  { id: 'Airtel', label: 'Airtel NG', accent: 'bg-rose-600 text-white', vtpassAirtimeId: 'airtel', vtpassDataId: 'airtel-data' },
  { id: 'Glo', label: 'Glo Mobile', accent: 'bg-emerald-600 text-white', vtpassAirtimeId: 'glo', vtpassDataId: 'glo-data' },
  { id: '9mobile', label: '9mobile', accent: 'bg-teal-800 text-white', vtpassAirtimeId: 'etisalat', vtpassDataId: 'etisalat-data' },
];

export const DATA_PLANS: DataPlanOption[] = [
  // MTN
  { id: 'mtn_1gb_1d', network: 'MTN', name: 'MTN 1GB Daily', dataAllowance: '1 GB', validity: '1 Day', price: 500, vtpassVariation: 'mtn-10mb-100' },
  { id: 'mtn_2_5gb_2d', network: 'MTN', name: 'MTN 2.5GB 2-Day', dataAllowance: '2.5 GB', validity: '2 Days', price: 900, vtpassVariation: 'mtn-2-5gb-900' },
  { id: 'mtn_6gb_7d', network: 'MTN', name: 'MTN 6GB Weekly', dataAllowance: '6 GB', validity: '7 Days', price: 2500, vtpassVariation: 'mtn-6gb-2500' },
  { id: 'mtn_15gb_30d', network: 'MTN', name: 'MTN 15GB Monthly', dataAllowance: '15 GB', validity: '30 Days', price: 5500, vtpassVariation: 'mtn-15gb-5500' },
  { id: 'mtn_40gb_30d', network: 'MTN', name: 'MTN 40GB Monthly', dataAllowance: '40 GB', validity: '30 Days', price: 11000, vtpassVariation: 'mtn-40gb-11000' },
  // Airtel
  { id: 'airtel_1gb_1d', network: 'Airtel', name: 'Airtel 1GB Daily', dataAllowance: '1 GB', validity: '1 Day', price: 500, vtpassVariation: 'airt-500' },
  { id: 'airtel_3gb_7d', network: 'Airtel', name: 'Airtel 3GB Weekly', dataAllowance: '3 GB', validity: '7 Days', price: 1500, vtpassVariation: 'airt-1500' },
  { id: 'airtel_10gb_30d', network: 'Airtel', name: 'Airtel 10GB Monthly', dataAllowance: '10 GB', validity: '30 Days', price: 4000, vtpassVariation: 'airt-4000' },
  { id: 'airtel_25gb_30d', network: 'Airtel', name: 'Airtel 25GB Monthly', dataAllowance: '25 GB', validity: '30 Days', price: 8000, vtpassVariation: 'airt-8000' },
  // Glo
  { id: 'glo_1_5gb_7d', network: 'Glo', name: 'Glo 1.5GB Weekly', dataAllowance: '1.5 GB', validity: '7 Days', price: 500, vtpassVariation: 'glo500' },
  { id: 'glo_7gb_7d', network: 'Glo', name: 'Glo 7GB Weekly', dataAllowance: '7 GB', validity: '7 Days', price: 2000, vtpassVariation: 'glo2000' },
  { id: 'glo_18gb_30d', network: 'Glo', name: 'Glo 18GB Monthly', dataAllowance: '18 GB', validity: '30 Days', price: 5000, vtpassVariation: 'glo5000' },
  { id: 'glo_50gb_30d', network: 'Glo', name: 'Glo 50GB Mega', dataAllowance: '50 GB', validity: '30 Days', price: 10000, vtpassVariation: 'glo10000' },
  // 9mobile
  { id: '9mobile_1gb_1d', network: '9mobile', name: '9mobile 1GB Daily', dataAllowance: '1 GB', validity: '1 Day', price: 450, vtpassVariation: 'eti-500' },
  { id: '9mobile_4_5gb_30d', network: '9mobile', name: '9mobile 4.5GB Monthly', dataAllowance: '4.5 GB', validity: '30 Days', price: 2000, vtpassVariation: 'eti-2000' },
  { id: '9mobile_15gb_30d', network: '9mobile', name: '9mobile 15GB Monthly', dataAllowance: '15 GB', validity: '30 Days', price: 5000, vtpassVariation: 'eti-5000' },
];

export const ELECTRICITY_DISCOS: ElectricityDisco[] = [
  { code: 'IKEDC', name: 'Ikeja Electric (IKEDC)', region: 'Lagos Mainland', vtpassServiceId: 'ikeja-electric' },
  { code: 'EKEDC', name: 'Eko Electric (EKEDC)', region: 'Lagos Island & South', vtpassServiceId: 'eko-electric' },
  { code: 'AEDC', name: 'Abuja Electric (AEDC)', region: 'FCT Abuja, Kogi, Niger, Nasarawa', vtpassServiceId: 'abuja-electric' },
  { code: 'IBEDC', name: 'Ibadan Electric (IBEDC)', region: 'Oyo, Ogun, Osun, Kwara', vtpassServiceId: 'ibadan-electric' },
  { code: 'PHEDC', name: 'Port Harcourt Electric (PHEDC)', region: 'Rivers, Bayelsa, Akwa Ibom', vtpassServiceId: 'portharcourt-electric' },
  { code: 'EEDC', name: 'Enugu Electric (EEDC)', region: 'Enugu, Anambra, Imo, Abia', vtpassServiceId: 'enugu-electric' },
  { code: 'KEDCO', name: 'Kano Electric (KEDCO)', region: 'Kano, Katsina, Jigawa', vtpassServiceId: 'kano-electric' },
];

export const CABLE_PROVIDERS: CableProvider[] = ['DStv', 'GOtv', 'StarTimes'];

export const CABLE_VTPASS_SERVICE: Record<CableProvider, string> = {
  DStv: 'dstv',
  GOtv: 'gotv',
  StarTimes: 'startimes',
};

export const CABLE_PACKAGES: CablePackageOption[] = [
  // DStv
  { id: 'dstv_padi', provider: 'DStv', name: 'DStv Padi', price: 3600, vtpassVariation: 'dstv-padi' },
  { id: 'dstv_yanga', provider: 'DStv', name: 'DStv Yanga', price: 5100, vtpassVariation: 'dstv-yanga' },
  { id: 'dstv_confam', provider: 'DStv', name: 'DStv Confam', price: 9300, vtpassVariation: 'dstv-confam' },
  { id: 'dstv_compact', provider: 'DStv', name: 'DStv Compact', price: 15700, vtpassVariation: 'dstv-compact' },
  { id: 'dstv_compact_plus', provider: 'DStv', name: 'DStv Compact Plus', price: 25000, vtpassVariation: 'dstv-compact-plus' },
  { id: 'dstv_premium', provider: 'DStv', name: 'DStv Premium', price: 37000, vtpassVariation: 'dstv-premium' },
  // GOtv
  { id: 'gotv_smallie', provider: 'GOtv', name: 'GOtv Smallie', price: 1575, vtpassVariation: 'gotv-smallie' },
  { id: 'gotv_jinja', provider: 'GOtv', name: 'GOtv Jinja', price: 3300, vtpassVariation: 'gotv-jinja' },
  { id: 'gotv_jolli', provider: 'GOtv', name: 'GOtv Jolli', price: 4850, vtpassVariation: 'gotv-jolli' },
  { id: 'gotv_max', provider: 'GOtv', name: 'GOtv Max', price: 7200, vtpassVariation: 'gotv-max' },
  { id: 'gotv_supa_plus', provider: 'GOtv', name: 'GOtv Supa Plus', price: 15700, vtpassVariation: 'gotv-supa-plus' },
  // StarTimes
  { id: 'startimes_nova', provider: 'StarTimes', name: 'StarTimes Nova', price: 1900, vtpassVariation: 'nova' },
  { id: 'startimes_basic', provider: 'StarTimes', name: 'StarTimes Basic', price: 3700, vtpassVariation: 'basic' },
  { id: 'startimes_smart', provider: 'StarTimes', name: 'StarTimes Smart', price: 4700, vtpassVariation: 'smart' },
  { id: 'startimes_classic', provider: 'StarTimes', name: 'StarTimes Classic', price: 5500, vtpassVariation: 'classic' },
  { id: 'startimes_super', provider: 'StarTimes', name: 'StarTimes Super', price: 9000, vtpassVariation: 'super' },
];

export interface NigerianBankOption {
  name: string;
  code: string;
}

export const NIGERIAN_BANK_OPTIONS: NigerianBankOption[] = [
  { name: 'Access Bank', code: '044' },
  { name: 'GTBank (Guaranty Trust)', code: '058' },
  { name: 'Zenith Bank', code: '057' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'UBA (United Bank for Africa)', code: '033' },
  { name: 'OPay Digital Services', code: '999992' },
  { name: 'PalmPay', code: '999991' },
  { name: 'Moniepoint MFB', code: '50515' },
  { name: 'Kuda Microfinance Bank', code: '50211' },
  { name: 'Fidelity Bank', code: '070' },
  { name: 'First City Monument Bank (FCMB)', code: '214' },
  { name: 'Polaris Bank', code: '076' },
  { name: 'Stanbic IBTC Bank', code: '221' },
  { name: 'Sterling Bank', code: '232' },
  { name: 'Union Bank of Nigeria', code: '032' },
  { name: 'Unity Bank', code: '215' },
  { name: 'Wema Bank', code: '035' },
  { name: 'Providus Bank', code: '101' },
  { name: 'Ecobank Nigeria', code: '050' },
  { name: 'Keystone Bank', code: '082' },
  { name: 'Jaiz Bank', code: '301' },
];

export const NIGERIAN_BANKS = NIGERIAN_BANK_OPTIONS.map((b) => b.name);

export const NIGERIAN_BANK_CODES: Record<string, string> = Object.fromEntries(
  NIGERIAN_BANK_OPTIONS.map((b) => [b.name, b.code])
);

/**
 * Global ports directory for destination fields across the portal.
 *
 * Every row is [UN/LOCODE, display name, ISO-3166 country, kind]. Kind is
 * "sea" (container seaport), "air" (cargo airport) or "dry" (inland / rail
 * terminal). Names are the trade names buyers type ("Jebel Ali", "Nhava
 * Sheva"), with aliases folded into `aliases` below so "JNPT", "Mumbai port"
 * or "Dammam" all resolve. The list covers the container ports and air cargo
 * hubs that Octopus ships to, every region; it is data, not a geocoder, so a
 * buyer can always type a city the list does not know.
 */
export type PortKind = "sea" | "air" | "dry";
export type Port = { code: string; name: string; country: string; kind: PortKind };

type Row = readonly [code: string, name: string, country: string, kind: PortKind];

const rows: readonly Row[] = [
  // ---- Middle East ---------------------------------------------------
  ["AEJEA", "Jebel Ali", "AE", "sea"], ["AEDXB", "Dubai (Port Rashid)", "AE", "sea"], ["AEDWC", "Dubai Al Maktoum Airport (DWC)", "AE", "air"],
  ["AEDXB-A", "Dubai International Airport (DXB)", "AE", "air"], ["AEKLF", "Khalifa Port, Abu Dhabi", "AE", "sea"], ["AEAUH", "Abu Dhabi Airport (AUH)", "AE", "air"],
  ["AESHJ", "Sharjah (Khalid Port)", "AE", "sea"], ["AEKHL", "Khor Fakkan", "AE", "sea"], ["AEAJM", "Ajman", "AE", "sea"], ["AERKT", "Ras Al Khaimah (Saqr Port)", "AE", "sea"], ["AEFJR", "Fujairah", "AE", "sea"],
  ["SADMM", "Dammam (King Abdulaziz Port)", "SA", "sea"], ["SAJED", "Jeddah Islamic Port", "SA", "sea"], ["SAKAC", "King Abdullah Port, Rabigh", "SA", "sea"], ["SARUH", "Riyadh Dry Port", "SA", "dry"], ["SARUH-A", "Riyadh Airport (RUH)", "SA", "air"], ["SAJUB", "Jubail", "SA", "sea"], ["SAYNB", "Yanbu", "SA", "sea"],
  ["QADOH", "Doha (Hamad Port)", "QA", "sea"], ["QADOH-A", "Doha Hamad Airport (DOH)", "QA", "air"],
  ["KWKWI", "Shuwaikh, Kuwait", "KW", "sea"], ["KWSAA", "Shuaiba, Kuwait", "KW", "sea"],
  ["BHKBS", "Khalifa Bin Salman Port, Bahrain", "BH", "sea"], ["OMSOH", "Sohar", "OM", "sea"], ["OMSLL", "Salalah", "OM", "sea"], ["OMMCT", "Muscat (Sultan Qaboos)", "OM", "sea"], ["OMDQM", "Duqm", "OM", "sea"],
  ["JOAQJ", "Aqaba", "JO", "sea"], ["IQUQR", "Umm Qasr", "IQ", "sea"], ["IQBSR", "Basra", "IQ", "sea"], ["IRBND", "Bandar Abbas", "IR", "sea"], ["IRBUZ", "Bushehr", "IR", "sea"],
  ["LBBEY", "Beirut", "LB", "sea"], ["ILASH", "Ashdod", "IL", "sea"], ["ILHFA", "Haifa", "IL", "sea"], ["YEADE", "Aden", "YE", "sea"], ["YEHOD", "Hodeidah", "YE", "sea"],
  ["TRMER", "Mersin", "TR", "sea"], ["TRIST", "Istanbul (Ambarli)", "TR", "sea"], ["TRIZM", "Izmir (Aliaga)", "TR", "sea"], ["TRGEM", "Gemlik", "TR", "sea"], ["TRISK", "Iskenderun", "TR", "sea"], ["TRIST-A", "Istanbul Airport (IST)", "TR", "air"],
  ["EGALY", "Alexandria", "EG", "sea"], ["EGPSD", "Port Said", "EG", "sea"], ["EGDAM", "Damietta", "EG", "sea"], ["EGSOK", "Sokhna", "EG", "sea"], ["EGCAI", "Cairo Airport (CAI)", "EG", "air"],

  // ---- South Asia ----------------------------------------------------
  ["INNSA", "Nhava Sheva (JNPT), Mumbai", "IN", "sea"], ["INBOM", "Mumbai Port", "IN", "sea"], ["INBOM-A", "Mumbai Airport (BOM)", "IN", "air"], ["INMUN", "Mundra", "IN", "sea"], ["INPAV", "Pipavav", "IN", "sea"], ["INHZA", "Hazira", "IN", "sea"],
  ["INMAA", "Chennai", "IN", "sea"], ["INMAA-A", "Chennai Airport (MAA)", "IN", "air"], ["INENR", "Ennore (Kamarajar)", "IN", "sea"], ["INKAT", "Kattupalli", "IN", "sea"], ["INTUT", "Tuticorin", "IN", "sea"], ["INCOK", "Cochin (Kochi)", "IN", "sea"], ["INCOK-A", "Cochin Airport (COK)", "IN", "air"], ["INVZM", "Vizhinjam", "IN", "sea"],
  ["INCCU", "Kolkata", "IN", "sea"], ["INHAL", "Haldia", "IN", "sea"], ["INVTZ", "Visakhapatnam", "IN", "sea"], ["INKRI", "Krishnapatnam", "IN", "sea"], ["INMRM", "Mormugao (Goa)", "IN", "sea"], ["INIXE", "New Mangalore", "IN", "sea"], ["INKAK", "Kakinada", "IN", "sea"], ["INPRT", "Paradip", "IN", "sea"],
  ["INDEL", "Delhi Airport (DEL)", "IN", "air"], ["INTKD", "Tughlakabad ICD, Delhi", "IN", "dry"], ["INBLR", "Bengaluru Airport (BLR)", "IN", "air"], ["INWFD", "Whitefield ICD, Bengaluru", "IN", "dry"], ["INHYD", "Hyderabad Airport (HYD)", "IN", "air"], ["INAMD", "Ahmedabad Airport (AMD)", "IN", "air"], ["INSBI", "Sabarmati ICD, Ahmedabad", "IN", "dry"], ["INLUH", "Ludhiana ICD", "IN", "dry"], ["INCCU-A", "Kolkata Airport (CCU)", "IN", "air"],
  ["PKKHI", "Karachi", "PK", "sea"], ["PKBQM", "Port Qasim", "PK", "sea"], ["PKLHE", "Lahore Airport (LHE)", "PK", "air"], ["PKGWD", "Gwadar", "PK", "sea"],
  ["BDCGP", "Chattogram (Chittagong)", "BD", "sea"], ["BDMGL", "Mongla", "BD", "sea"], ["BDDAC", "Dhaka Airport (DAC)", "BD", "air"],
  ["LKCMB", "Colombo", "LK", "sea"], ["LKHBA", "Hambantota", "LK", "sea"], ["MVMLE", "Malé", "MV", "sea"], ["NPKTM", "Kathmandu Airport (KTM)", "NP", "air"], ["NPBIR", "Birgunj ICD", "NP", "dry"],

  // ---- East & Southeast Asia -----------------------------------------
  ["CNSHA", "Shanghai", "CN", "sea"], ["CNNGB", "Ningbo-Zhoushan", "CN", "sea"], ["CNSZX", "Shenzhen (Yantian)", "CN", "sea"], ["CNSHK", "Shekou, Shenzhen", "CN", "sea"], ["CNCWN", "Chiwan, Shenzhen", "CN", "sea"], ["CNDCB", "Da Chan Bay, Shenzhen", "CN", "sea"],
  ["CNCAN", "Guangzhou (Nansha)", "CN", "sea"], ["CNHUA", "Huangpu, Guangzhou", "CN", "sea"], ["CNFOS", "Foshan", "CN", "sea"], ["CNZUH", "Zhuhai (Gaolan)", "CN", "sea"], ["CNZSN", "Zhongshan", "CN", "sea"], ["CNDGG", "Dongguan (Humen)", "CN", "sea"],
  ["CNTAO", "Qingdao", "CN", "sea"], ["CNTXG", "Tianjin (Xingang)", "CN", "sea"], ["CNDLC", "Dalian", "CN", "sea"], ["CNXMN", "Xiamen", "CN", "sea"], ["CNFOC", "Fuzhou", "CN", "sea"], ["CNLYG", "Lianyungang", "CN", "sea"], ["CNYTN", "Yantai", "CN", "sea"], ["CNRZH", "Rizhao", "CN", "sea"], ["CNNKG", "Nanjing", "CN", "sea"], ["CNWUH", "Wuhan", "CN", "sea"], ["CNCKG", "Chongqing", "CN", "sea"], ["CNHAK", "Haikou", "CN", "sea"], ["CNBHY", "Beihai", "CN", "sea"], ["CNFAN", "Fangcheng", "CN", "sea"], ["CNYIW", "Yiwu", "CN", "dry"],
  ["CNPVG", "Shanghai Pudong Airport (PVG)", "CN", "air"], ["CNCAN-A", "Guangzhou Baiyun Airport (CAN)", "CN", "air"], ["CNSZX-A", "Shenzhen Bao'an Airport (SZX)", "CN", "air"], ["CNPEK", "Beijing Capital Airport (PEK)", "CN", "air"], ["CNHGH", "Hangzhou Airport (HGH)", "CN", "air"], ["CNCTU", "Chengdu Airport (CTU)", "CN", "air"], ["CNCGO", "Zhengzhou Airport (CGO)", "CN", "air"],
  ["HKHKG", "Hong Kong", "HK", "sea"], ["HKHKG-A", "Hong Kong Airport (HKG)", "HK", "air"], ["MOMFM", "Macau", "MO", "sea"],
  ["TWKHH", "Kaohsiung", "TW", "sea"], ["TWKEL", "Keelung", "TW", "sea"], ["TWTXG", "Taichung", "TW", "sea"], ["TWTPE", "Taoyuan Airport (TPE)", "TW", "air"],
  ["KRPUS", "Busan", "KR", "sea"], ["KRINC", "Incheon", "KR", "sea"], ["KRICN", "Incheon Airport (ICN)", "KR", "air"], ["KRKAN", "Gwangyang", "KR", "sea"], ["KRUSN", "Ulsan", "KR", "sea"],
  ["JPTYO", "Tokyo", "JP", "sea"], ["JPYOK", "Yokohama", "JP", "sea"], ["JPNGO", "Nagoya", "JP", "sea"], ["JPOSA", "Osaka", "JP", "sea"], ["JPUKB", "Kobe", "JP", "sea"], ["JPHKT", "Hakata (Fukuoka)", "JP", "sea"], ["JPNRT", "Tokyo Narita Airport (NRT)", "JP", "air"], ["JPKIX", "Osaka Kansai Airport (KIX)", "JP", "air"],
  ["SGSIN", "Singapore", "SG", "sea"], ["SGSIN-A", "Singapore Changi Airport (SIN)", "SG", "air"],
  ["MYPKG", "Port Klang", "MY", "sea"], ["MYTPP", "Tanjung Pelepas", "MY", "sea"], ["MYPEN", "Penang", "MY", "sea"], ["MYPGU", "Pasir Gudang", "MY", "sea"], ["MYBKI", "Kota Kinabalu", "MY", "sea"], ["MYKCH", "Kuching", "MY", "sea"], ["MYKUL", "Kuala Lumpur Airport (KUL)", "MY", "air"],
  ["IDJKT", "Jakarta (Tanjung Priok)", "ID", "sea"], ["IDSUB", "Surabaya (Tanjung Perak)", "ID", "sea"], ["IDSRG", "Semarang", "ID", "sea"], ["IDBLW", "Belawan (Medan)", "ID", "sea"], ["IDMAK", "Makassar", "ID", "sea"], ["IDBPN", "Balikpapan", "ID", "sea"], ["IDCGK", "Jakarta Airport (CGK)", "ID", "air"], ["IDBTM", "Batam", "ID", "sea"],
  ["THLCH", "Laem Chabang", "TH", "sea"], ["THBKK", "Bangkok", "TH", "sea"], ["THBKK-A", "Bangkok Suvarnabhumi Airport (BKK)", "TH", "air"], ["THSGZ", "Songkhla", "TH", "sea"],
  ["VNSGN", "Ho Chi Minh City (Cat Lai)", "VN", "sea"], ["VNCMT", "Cai Mep", "VN", "sea"], ["VNHPH", "Haiphong", "VN", "sea"], ["VNDAD", "Da Nang", "VN", "sea"], ["VNHAN", "Hanoi Airport (HAN)", "VN", "air"], ["VNSGN-A", "Ho Chi Minh Airport (SGN)", "VN", "air"],
  ["PHMNL", "Manila", "PH", "sea"], ["PHMNN", "Manila North Harbor", "PH", "sea"], ["PHCEB", "Cebu", "PH", "sea"], ["PHDVO", "Davao", "PH", "sea"], ["PHSFS", "Subic Bay", "PH", "sea"], ["PHBTG", "Batangas", "PH", "sea"],
  ["KHPNH", "Phnom Penh", "KH", "sea"], ["KHKOS", "Sihanoukville", "KH", "sea"], ["MMRGN", "Yangon", "MM", "sea"], ["LAVTE", "Vientiane", "LA", "dry"], ["BNBWN", "Muara, Brunei", "BN", "sea"], ["MNULN", "Ulaanbaatar", "MN", "dry"],

  // ---- Oceania -------------------------------------------------------
  ["AUSYD", "Sydney (Port Botany)", "AU", "sea"], ["AUMEL", "Melbourne", "AU", "sea"], ["AUBNE", "Brisbane", "AU", "sea"], ["AUFRE", "Fremantle (Perth)", "AU", "sea"], ["AUADL", "Adelaide", "AU", "sea"], ["AUDRW", "Darwin", "AU", "sea"], ["AUHBA", "Hobart", "AU", "sea"], ["AUSYD-A", "Sydney Airport (SYD)", "AU", "air"], ["AUMEL-A", "Melbourne Airport (MEL)", "AU", "air"],
  ["NZAKL", "Auckland", "NZ", "sea"], ["NZTRG", "Tauranga", "NZ", "sea"], ["NZLYT", "Lyttelton (Christchurch)", "NZ", "sea"], ["NZWLG", "Wellington", "NZ", "sea"], ["NZNPE", "Napier", "NZ", "sea"],
  ["PGPOM", "Port Moresby", "PG", "sea"], ["PGLAE", "Lae", "PG", "sea"], ["FJSUV", "Suva", "FJ", "sea"], ["FJLTK", "Lautoka", "FJ", "sea"], ["NCNOU", "Nouméa", "NC", "sea"], ["PFPPT", "Papeete", "PF", "sea"], ["WSAPW", "Apia", "WS", "sea"], ["TOTBU", "Nuku'alofa", "TO", "sea"], ["VUVLI", "Port Vila", "VU", "sea"], ["SBHIR", "Honiara", "SB", "sea"], ["GUGUM", "Guam", "GU", "sea"],

  // ---- Africa --------------------------------------------------------
  ["ZADUR", "Durban", "ZA", "sea"], ["ZACPT", "Cape Town", "ZA", "sea"], ["ZAPLZ", "Port Elizabeth (Gqeberha)", "ZA", "sea"], ["ZAZBA", "Ngqura (Coega)", "ZA", "sea"], ["ZARCB", "Richards Bay", "ZA", "sea"], ["ZAJNB", "Johannesburg Airport (JNB)", "ZA", "air"], ["ZACOR", "City Deep, Johannesburg", "ZA", "dry"],
  ["KEMBA", "Mombasa", "KE", "sea"], ["KENBO", "Nairobi Airport (NBO)", "KE", "air"], ["KENBO-D", "Nairobi ICD (Embakasi)", "KE", "dry"], ["KELAU", "Lamu", "KE", "sea"],
  ["TZDAR", "Dar es Salaam", "TZ", "sea"], ["TZZNZ", "Zanzibar", "TZ", "sea"], ["TZTGT", "Tanga", "TZ", "sea"], ["UGKLA", "Kampala", "UG", "dry"], ["UGEBB", "Entebbe Airport (EBB)", "UG", "air"], ["RWKGL", "Kigali", "RW", "dry"], ["BIBJM", "Bujumbura", "BI", "dry"],
  ["ETADD", "Addis Ababa Airport (ADD)", "ET", "air"], ["ETMOJ", "Modjo Dry Port", "ET", "dry"], ["DJJIB", "Djibouti", "DJ", "sea"], ["SOMGQ", "Mogadishu", "SO", "sea"], ["SOBBO", "Berbera", "SO", "sea"], ["SDPZU", "Port Sudan", "SD", "sea"], ["ERMSW", "Massawa", "ER", "sea"],
  ["NGLOS", "Lagos (Apapa)", "NG", "sea"], ["NGTIN", "Tin Can Island, Lagos", "NG", "sea"], ["NGLEK", "Lekki", "NG", "sea"], ["NGONN", "Onne", "NG", "sea"], ["NGPHC", "Port Harcourt", "NG", "sea"], ["NGLOS-A", "Lagos Airport (LOS)", "NG", "air"], ["NGABV", "Abuja Airport (ABV)", "NG", "air"], ["NGCBQ", "Calabar", "NG", "sea"],
  ["GHTEM", "Tema", "GH", "sea"], ["GHTKD", "Takoradi", "GH", "sea"], ["GHACC", "Accra Airport (ACC)", "GH", "air"], ["CIABJ", "Abidjan", "CI", "sea"], ["CISPY", "San Pedro", "CI", "sea"], ["SNDKR", "Dakar", "SN", "sea"], ["TGLFW", "Lomé", "TG", "sea"], ["BJCOO", "Cotonou", "BJ", "sea"], ["CMDLA", "Douala", "CM", "sea"], ["CMKBI", "Kribi", "CM", "sea"], ["GALBV", "Libreville (Owendo)", "GA", "sea"], ["CGPNR", "Pointe-Noire", "CG", "sea"], ["CDMAT", "Matadi", "CD", "sea"], ["CDFIH", "Kinshasa", "CD", "dry"], ["CDFBM", "Lubumbashi", "CD", "dry"], ["AOLAD", "Luanda", "AO", "sea"], ["AOLOB", "Lobito", "AO", "sea"], ["GNCKY", "Conakry", "GN", "sea"], ["SLFNA", "Freetown", "SL", "sea"], ["LRMLW", "Monrovia", "LR", "sea"], ["GMBJL", "Banjul", "GM", "sea"], ["MRNKC", "Nouakchott", "MR", "sea"], ["CVRAI", "Praia", "CV", "sea"], ["GQSSG", "Malabo", "GQ", "sea"], ["GQBSG", "Bata", "GQ", "sea"],
  ["MAPTM", "Tanger Med", "MA", "sea"], ["MACAS", "Casablanca", "MA", "sea"], ["MAAGA", "Agadir", "MA", "sea"], ["DZALG", "Algiers", "DZ", "sea"], ["DZORN", "Oran", "DZ", "sea"], ["DZBJA", "Béjaïa", "DZ", "sea"], ["DZSKI", "Skikda", "DZ", "sea"], ["TNRDS", "Radès (Tunis)", "TN", "sea"], ["TNSFA", "Sfax", "TN", "sea"], ["LYTIP", "Tripoli", "LY", "sea"], ["LYMRA", "Misurata", "LY", "sea"], ["LYBEN", "Benghazi", "LY", "sea"],
  ["MZMPM", "Maputo", "MZ", "sea"], ["MZBEW", "Beira", "MZ", "sea"], ["MZMNC", "Nacala", "MZ", "sea"], ["NAWVB", "Walvis Bay", "NA", "sea"], ["ZMLUN", "Lusaka", "ZM", "dry"], ["ZWHRE", "Harare", "ZW", "dry"], ["BWGBE", "Gaborone", "BW", "dry"], ["MWLLW", "Lilongwe", "MW", "dry"], ["MGTMM", "Toamasina", "MG", "sea"], ["MUPLU", "Port Louis", "MU", "sea"], ["SCPOV", "Port Victoria", "SC", "sea"], ["REPDG", "Port Réunion", "RE", "sea"], ["KMYVA", "Moroni", "KM", "sea"],

  // ---- Europe --------------------------------------------------------
  ["NLRTM", "Rotterdam", "NL", "sea"], ["NLAMS", "Amsterdam", "NL", "sea"], ["NLAMS-A", "Amsterdam Schiphol Airport (AMS)", "NL", "air"], ["NLVLI", "Vlissingen", "NL", "sea"], ["NLMOE", "Moerdijk", "NL", "sea"],
  ["BEANR", "Antwerp", "BE", "sea"], ["BEZEE", "Zeebrugge", "BE", "sea"], ["BEGNE", "Ghent", "BE", "sea"], ["BELGG", "Liège Airport (LGG)", "BE", "air"], ["BEBRU", "Brussels Airport (BRU)", "BE", "air"], ["LULUX", "Luxembourg Airport (LUX)", "LU", "air"],
  ["DEHAM", "Hamburg", "DE", "sea"], ["DEBRV", "Bremerhaven", "DE", "sea"], ["DEWVN", "Wilhelmshaven", "DE", "sea"], ["DEFRA", "Frankfurt Airport (FRA)", "DE", "air"], ["DEDUI", "Duisburg", "DE", "dry"], ["DELEJ", "Leipzig Airport (LEJ)", "DE", "air"], ["DEMUC", "Munich Airport (MUC)", "DE", "air"], ["DECGN", "Cologne Airport (CGN)", "DE", "air"], ["DEROS", "Rostock", "DE", "sea"], ["DEKEL", "Kiel", "DE", "sea"], ["DELBC", "Lübeck", "DE", "sea"],
  ["GBFXT", "Felixstowe", "GB", "sea"], ["GBSOU", "Southampton", "GB", "sea"], ["GBLGP", "London Gateway", "GB", "sea"], ["GBTIL", "Tilbury", "GB", "sea"], ["GBLIV", "Liverpool", "GB", "sea"], ["GBTEE", "Teesport", "GB", "sea"], ["GBHUL", "Hull", "GB", "sea"], ["GBIMM", "Immingham", "GB", "sea"], ["GBGRG", "Grangemouth", "GB", "sea"], ["GBBRS", "Bristol (Avonmouth)", "GB", "sea"], ["GBBEL", "Belfast", "GB", "sea"], ["GBLHR", "London Heathrow Airport (LHR)", "GB", "air"], ["GBEMA", "East Midlands Airport (EMA)", "GB", "air"], ["GBMAN", "Manchester Airport (MAN)", "GB", "air"], ["GBSTN", "London Stansted Airport (STN)", "GB", "air"], ["GBDVR", "Dover", "GB", "sea"], ["GBPME", "Portsmouth", "GB", "sea"], ["GBTHP", "Thamesport", "GB", "sea"],
  ["IEDUB", "Dublin", "IE", "sea"], ["IEORK", "Cork", "IE", "sea"], ["IEDUB-A", "Dublin Airport (DUB)", "IE", "air"],
  ["FRLEH", "Le Havre", "FR", "sea"], ["FRMRS", "Marseille-Fos", "FR", "sea"], ["FRDKK", "Dunkirk", "FR", "sea"], ["FRCDG", "Paris Charles de Gaulle Airport (CDG)", "FR", "air"], ["FRURO", "Rouen", "FR", "sea"], ["FRNTE", "Nantes–Saint-Nazaire", "FR", "sea"], ["FRBOD", "Bordeaux", "FR", "sea"], ["FRLIO", "Lyon", "FR", "dry"], ["FRCQF", "Calais", "FR", "sea"],
  ["ESVLC", "Valencia", "ES", "sea"], ["ESALG", "Algeciras", "ES", "sea"], ["ESBCN", "Barcelona", "ES", "sea"], ["ESBIO", "Bilbao", "ES", "sea"], ["ESMAD", "Madrid Airport (MAD)", "ES", "air"], ["ESLPA", "Las Palmas", "ES", "sea"], ["ESTCI", "Tenerife", "ES", "sea"], ["ESVGO", "Vigo", "ES", "sea"], ["ESSVQ", "Seville", "ES", "sea"], ["ESAGP", "Málaga", "ES", "sea"], ["ESCAS", "Castellón", "ES", "sea"], ["ESTAR", "Tarragona", "ES", "sea"], ["ESPMI", "Palma de Mallorca", "ES", "sea"],
  ["PTLIS", "Lisbon", "PT", "sea"], ["PTSIE", "Sines", "PT", "sea"], ["PTLEI", "Leixões (Porto)", "PT", "sea"], ["PTSET", "Setúbal", "PT", "sea"],
  ["ITGOA", "Genoa", "IT", "sea"], ["ITSPE", "La Spezia", "IT", "sea"], ["ITGIT", "Gioia Tauro", "IT", "sea"], ["ITLIV", "Livorno", "IT", "sea"], ["ITNAP", "Naples", "IT", "sea"], ["ITVCE", "Venice", "IT", "sea"], ["ITTRS", "Trieste", "IT", "sea"], ["ITMXP", "Milan Malpensa Airport (MXP)", "IT", "air"], ["ITSAL", "Salerno", "IT", "sea"], ["ITRAN", "Ravenna", "IT", "sea"], ["ITAOI", "Ancona", "IT", "sea"], ["ITBRI", "Bari", "IT", "sea"], ["ITCTA", "Catania", "IT", "sea"], ["ITPMO", "Palermo", "IT", "sea"], ["ITCAG", "Cagliari", "IT", "sea"], ["ITCVV", "Civitavecchia (Rome)", "IT", "sea"], ["ITFCO", "Rome Fiumicino Airport (FCO)", "IT", "air"],
  ["GRPIR", "Piraeus", "GR", "sea"], ["GRSKG", "Thessaloniki", "GR", "sea"], ["GRHER", "Heraklion", "GR", "sea"], ["MTMAR", "Marsaxlokk (Malta Freeport)", "MT", "sea"], ["CYLMS", "Limassol", "CY", "sea"],
  ["SIKOP", "Koper", "SI", "sea"], ["HRRJK", "Rijeka", "HR", "sea"], ["HRPLE", "Ploče", "HR", "sea"], ["HRSPU", "Split", "HR", "sea"], ["MEBAR", "Bar", "ME", "sea"], ["ALDRZ", "Durrës", "AL", "sea"], ["BGVAR", "Varna", "BG", "sea"], ["BGBOJ", "Burgas", "BG", "sea"], ["ROCND", "Constanța", "RO", "sea"], ["UAODS", "Odesa", "UA", "sea"], ["GEPTI", "Poti", "GE", "sea"], ["GEBUS", "Batumi", "GE", "sea"],
  ["ATVIE", "Vienna Airport (VIE)", "AT", "air"], ["ATLNZ", "Linz", "AT", "dry"], ["CHZRH", "Zurich Airport (ZRH)", "CH", "air"], ["CHBSL", "Basel", "CH", "dry"], ["CHGVA", "Geneva Airport (GVA)", "CH", "air"],
  ["PLGDN", "Gdańsk", "PL", "sea"], ["PLGDY", "Gdynia", "PL", "sea"], ["PLSZZ", "Szczecin", "PL", "sea"], ["PLWAW", "Warsaw Airport (WAW)", "PL", "air"], ["PLLCJ", "Łódź", "PL", "dry"], ["CZPRG", "Prague Airport (PRG)", "CZ", "air"], ["CZMLD", "Mělník", "CZ", "dry"], ["SKBTS", "Bratislava", "SK", "dry"], ["HUBUD", "Budapest Airport (BUD)", "HU", "air"], ["HUSOR", "Sopron", "HU", "dry"], ["RSBEG", "Belgrade", "RS", "dry"],
  ["DKAAR", "Aarhus", "DK", "sea"], ["DKCPH", "Copenhagen", "DK", "sea"], ["DKFRC", "Fredericia", "DK", "sea"], ["SEGOT", "Gothenburg", "SE", "sea"], ["SESTO", "Stockholm", "SE", "sea"], ["SEHEL", "Helsingborg", "SE", "sea"], ["SEMMA", "Malmö", "SE", "sea"], ["NOOSL", "Oslo", "NO", "sea"], ["NOBGO", "Bergen", "NO", "sea"], ["NOSVG", "Stavanger", "NO", "sea"], ["FIHEL", "Helsinki (Vuosaari)", "FI", "sea"], ["FIKTK", "Kotka (HaminaKotka)", "FI", "sea"], ["FITKU", "Turku", "FI", "sea"], ["FIRAU", "Rauma", "FI", "sea"], ["ISREY", "Reykjavík", "IS", "sea"],
  ["EETLL", "Tallinn (Muuga)", "EE", "sea"], ["LVRIX", "Riga", "LV", "sea"], ["LTKLJ", "Klaipėda", "LT", "sea"], ["RULED", "St Petersburg", "RU", "sea"], ["RUNVS", "Novorossiysk", "RU", "sea"], ["RUVVO", "Vladivostok", "RU", "sea"], ["RUMOW", "Moscow", "RU", "dry"], ["RUKGD", "Kaliningrad", "RU", "sea"], ["BYMSQ", "Minsk", "BY", "dry"], ["KZALA", "Almaty", "KZ", "dry"], ["KZAST", "Astana", "KZ", "dry"], ["KZAKT", "Aktau", "KZ", "sea"], ["KZKHO", "Khorgos Gateway", "KZ", "dry"], ["UZTAS", "Tashkent", "UZ", "dry"], ["AZBAK", "Baku (Alat)", "AZ", "sea"], ["AMEVN", "Yerevan", "AM", "dry"], ["KGFRU", "Bishkek", "KG", "dry"], ["TJDYU", "Dushanbe", "TJ", "dry"], ["TMASB", "Ashgabat", "TM", "dry"], ["AFKBL", "Kabul", "AF", "dry"],

  // ---- North America -------------------------------------------------
  ["USLAX", "Los Angeles", "US", "sea"], ["USLGB", "Long Beach", "US", "sea"], ["USNYC", "New York / New Jersey", "US", "sea"], ["USSAV", "Savannah", "US", "sea"], ["USHOU", "Houston", "US", "sea"], ["USSEA", "Seattle", "US", "sea"], ["USTIW", "Tacoma", "US", "sea"], ["USOAK", "Oakland", "US", "sea"], ["USORF", "Norfolk", "US", "sea"], ["USCHS", "Charleston", "US", "sea"], ["USMIA", "Miami", "US", "sea"], ["USPEF", "Port Everglades", "US", "sea"], ["USJAX", "Jacksonville", "US", "sea"], ["USBAL", "Baltimore", "US", "sea"], ["USPHL", "Philadelphia", "US", "sea"], ["USBOS", "Boston", "US", "sea"], ["USMSY", "New Orleans", "US", "sea"], ["USMOB", "Mobile", "US", "sea"], ["USTPA", "Tampa", "US", "sea"], ["USSAN", "San Diego", "US", "sea"], ["USPDX", "Portland (OR)", "US", "sea"], ["USWIL", "Wilmington (NC)", "US", "sea"], ["USHNL", "Honolulu", "US", "sea"], ["USANC", "Anchorage Airport (ANC)", "US", "air"],
  ["USCHI", "Chicago", "US", "dry"], ["USDAL", "Dallas–Fort Worth", "US", "dry"], ["USATL", "Atlanta", "US", "dry"], ["USMEM", "Memphis", "US", "dry"], ["USKCK", "Kansas City", "US", "dry"], ["USDEN", "Denver", "US", "dry"], ["USCMH", "Columbus (OH)", "US", "dry"], ["USDET", "Detroit", "US", "dry"], ["USCLE", "Cleveland", "US", "dry"], ["USMSP", "Minneapolis", "US", "dry"], ["USSTL", "St Louis", "US", "dry"], ["USSLC", "Salt Lake City", "US", "dry"], ["USPHX", "Phoenix", "US", "dry"], ["USLAS", "Las Vegas", "US", "dry"], ["USLRD", "Laredo", "US", "dry"], ["USELP", "El Paso", "US", "dry"],
  ["USJFK", "New York JFK Airport (JFK)", "US", "air"], ["USORD", "Chicago O'Hare Airport (ORD)", "US", "air"], ["USLAX-A", "Los Angeles Airport (LAX)", "US", "air"], ["USMIA-A", "Miami Airport (MIA)", "US", "air"], ["USSFO", "San Francisco Airport (SFO)", "US", "air"], ["USDFW", "Dallas Airport (DFW)", "US", "air"], ["USATL-A", "Atlanta Airport (ATL)", "US", "air"], ["USIAH", "Houston Airport (IAH)", "US", "air"], ["USSDF", "Louisville Airport (SDF)", "US", "air"], ["USCVG", "Cincinnati Airport (CVG)", "US", "air"],
  ["CAVAN", "Vancouver", "CA", "sea"], ["CAPRR", "Prince Rupert", "CA", "sea"], ["CAMTR", "Montreal", "CA", "sea"], ["CAHAL", "Halifax", "CA", "sea"], ["CATOR", "Toronto", "CA", "dry"], ["CAYYZ", "Toronto Pearson Airport (YYZ)", "CA", "air"], ["CACAL", "Calgary", "CA", "dry"], ["CAEDM", "Edmonton", "CA", "dry"], ["CAWNP", "Winnipeg", "CA", "dry"], ["CASJB", "Saint John", "CA", "sea"], ["CAYVR", "Vancouver Airport (YVR)", "CA", "air"],
  ["MXZLO", "Manzanillo", "MX", "sea"], ["MXLZC", "Lázaro Cárdenas", "MX", "sea"], ["MXVER", "Veracruz", "MX", "sea"], ["MXATM", "Altamira", "MX", "sea"], ["MXESE", "Ensenada", "MX", "sea"], ["MXMEX", "Mexico City", "MX", "dry"], ["MXMEX-A", "Mexico City Airport (MEX)", "MX", "air"], ["MXGDL", "Guadalajara", "MX", "dry"], ["MXMTY", "Monterrey", "MX", "dry"], ["MXPGO", "Progreso", "MX", "sea"], ["MXTUX", "Tuxpan", "MX", "sea"], ["MXMZT", "Mazatlán", "MX", "sea"],

  // ---- Central America & Caribbean -----------------------------------
  ["PAMIT", "Manzanillo (Colón)", "PA", "sea"], ["PACTB", "Cristóbal", "PA", "sea"], ["PABLB", "Balboa", "PA", "sea"], ["PAONX", "Colón Free Zone", "PA", "sea"], ["PAPTY", "Panama City Airport (PTY)", "PA", "air"],
  ["CRLIO", "Puerto Limón (Moín)", "CR", "sea"], ["CRCAL", "Caldera", "CR", "sea"], ["GTPRQ", "Puerto Quetzal", "GT", "sea"], ["GTSTC", "Santo Tomás de Castilla", "GT", "sea"], ["GTPBR", "Puerto Barrios", "GT", "sea"], ["HNPCR", "Puerto Cortés", "HN", "sea"], ["SVAQJ", "Acajutla", "SV", "sea"], ["NICIO", "Corinto", "NI", "sea"], ["BZBZE", "Belize City", "BZ", "sea"],
  ["DOCAU", "Caucedo", "DO", "sea"], ["DOHAI", "Río Haina", "DO", "sea"], ["DOSDQ", "Santo Domingo", "DO", "sea"], ["DOPOP", "Puerto Plata", "DO", "sea"], ["JMKIN", "Kingston", "JM", "sea"], ["JMMBJ", "Montego Bay", "JM", "sea"], ["TTPOS", "Port of Spain", "TT", "sea"], ["TTPTS", "Point Lisas", "TT", "sea"], ["BBBGI", "Bridgetown", "BB", "sea"], ["BSFPO", "Freeport", "BS", "sea"], ["BSNAS", "Nassau", "BS", "sea"], ["HTPAP", "Port-au-Prince", "HT", "sea"], ["CUHAV", "Havana (Mariel)", "CU", "sea"], ["PRSJU", "San Juan", "PR", "sea"], ["CWWIL", "Willemstad", "CW", "sea"], ["AWAUA", "Oranjestad", "AW", "sea"], ["KYGEC", "George Town", "KY", "sea"], ["BMBDA", "Hamilton", "BM", "sea"], ["LCCAS", "Castries", "LC", "sea"], ["GDGND", "St George's", "GD", "sea"], ["AGANU", "St John's", "AG", "sea"], ["VCKTN", "Kingstown", "VC", "sea"], ["KNBAS", "Basseterre", "KN", "sea"], ["DMRSU", "Roseau", "DM", "sea"], ["GPPTP", "Pointe-à-Pitre", "GP", "sea"], ["MQFDF", "Fort-de-France", "MQ", "sea"], ["SXPHI", "Philipsburg", "SX", "sea"], ["VGTOV", "Tortola", "VG", "sea"], ["VISTT", "St Thomas", "VI", "sea"], ["TCPLS", "Providenciales", "TC", "sea"],

  // ---- South America -------------------------------------------------
  ["BRSSZ", "Santos", "BR", "sea"], ["BRPNG", "Paranaguá", "BR", "sea"], ["BRRIG", "Rio Grande", "BR", "sea"], ["BRITJ", "Itajaí", "BR", "sea"], ["BRNVT", "Navegantes", "BR", "sea"], ["BRRIO", "Rio de Janeiro", "BR", "sea"], ["BRSUA", "Suape", "BR", "sea"], ["BRPEC", "Pecém", "BR", "sea"], ["BRSSA", "Salvador", "BR", "sea"], ["BRVIX", "Vitória", "BR", "sea"], ["BRMAO", "Manaus", "BR", "sea"], ["BRGRU", "São Paulo Guarulhos Airport (GRU)", "BR", "air"], ["BRVCP", "Campinas Viracopos Airport (VCP)", "BR", "air"], ["BRFOR", "Fortaleza", "BR", "sea"], ["BRPOA", "Porto Alegre", "BR", "sea"], ["BRSFS", "São Francisco do Sul", "BR", "sea"], ["BRIOA", "Itapoá", "BR", "sea"], ["BRBEL", "Belém", "BR", "sea"], ["BRVDC", "Vila do Conde", "BR", "sea"],
  ["ARBUE", "Buenos Aires", "AR", "sea"], ["ARZAE", "Zárate", "AR", "sea"], ["ARROS", "Rosario", "AR", "sea"], ["ARBHI", "Bahía Blanca", "AR", "sea"], ["AREZE", "Buenos Aires Ezeiza Airport (EZE)", "AR", "air"], ["ARCOR", "Córdoba", "AR", "dry"], ["ARMDZ", "Mendoza", "AR", "dry"],
  ["CLSAI", "San Antonio", "CL", "sea"], ["CLVAP", "Valparaíso", "CL", "sea"], ["CLIQQ", "Iquique", "CL", "sea"], ["CLANF", "Antofagasta", "CL", "sea"], ["CLSVE", "San Vicente (Talcahuano)", "CL", "sea"], ["CLARI", "Arica", "CL", "sea"], ["CLSCL", "Santiago Airport (SCL)", "CL", "air"], ["CLPUQ", "Punta Arenas", "CL", "sea"],
  ["PECLL", "Callao (Lima)", "PE", "sea"], ["PEPAI", "Paita", "PE", "sea"], ["PEMRI", "Matarani", "PE", "sea"], ["PECHY", "Chancay", "PE", "sea"], ["PELIM", "Lima Airport (LIM)", "PE", "air"],
  ["COCTG", "Cartagena", "CO", "sea"], ["COBUN", "Buenaventura", "CO", "sea"], ["COBAQ", "Barranquilla", "CO", "sea"], ["COSMR", "Santa Marta", "CO", "sea"], ["COBOG", "Bogotá Airport (BOG)", "CO", "air"], ["COMDE", "Medellín", "CO", "dry"],
  ["ECGYE", "Guayaquil", "EC", "sea"], ["ECPSJ", "Posorja", "EC", "sea"], ["ECESM", "Esmeraldas", "EC", "sea"], ["ECMEC", "Manta", "EC", "sea"], ["ECUIO", "Quito Airport (UIO)", "EC", "air"],
  ["UYMVD", "Montevideo", "UY", "sea"], ["PYASU", "Asunción", "PY", "sea"], ["BOLPB", "La Paz", "BO", "dry"], ["BOSRZ", "Santa Cruz", "BO", "dry"], ["VELAG", "La Guaira", "VE", "sea"], ["VEPBL", "Puerto Cabello", "VE", "sea"], ["GYGEO", "Georgetown", "GY", "sea"], ["SRPBM", "Paramaribo", "SR", "sea"], ["GFCAY", "Cayenne", "GF", "sea"],
];

/** Extra names buyers type, mapped to a code above. Keys are normalized. */
const aliases: Record<string, string> = {
  jnpt: "INNSA", "jawaharlal nehru": "INNSA", "nhava sheva": "INNSA", "navi mumbai": "INNSA", bombay: "INBOM", madras: "INMAA", calcutta: "INCCU", cochin: "INCOK", kochi: "INCOK", vizag: "INVTZ", bangalore: "INBLR", bengaluru: "INBLR",
  "jebel ali": "AEJEA", jafza: "AEJEA", dubai: "AEJEA", dwc: "AEDWC", dxb: "AEDXB-A", "abu dhabi": "AEKLF", khalifa: "AEKLF", sharjah: "AESHJ", "khor fakkan": "AEKHL", rak: "AERKT",
  dammam: "SADMM", riyadh: "SARUH", jeddah: "SAJED", jiddah: "SAJED", doha: "QADOH", hamad: "QADOH", kuwait: "KWKWI", bahrain: "BHKBS", manama: "BHKBS", muscat: "OMMCT", sohar: "OMSOH", salalah: "OMSLL",
  istanbul: "TRIST", ambarli: "TRIST", mersin: "TRMER", "ain sokhna": "EGSOK", sokhna: "EGSOK", "port said": "EGPSD",
  shanghai: "CNSHA", ningbo: "CNNGB", yantian: "CNSZX", shenzhen: "CNSZX", shekou: "CNSHK", guangzhou: "CNCAN", nansha: "CNCAN", canton: "CNCAN", qingdao: "CNTAO", tianjin: "CNTXG", xingang: "CNTXG", xiamen: "CNXMN", "hong kong": "HKHKG", hongkong: "HKHKG", hkg: "HKHKG-A", pvg: "CNPVG", busan: "KRPUS", pusan: "KRPUS", "port klang": "MYPKG", klang: "MYPKG", "tanjung pelepas": "MYTPP", ptp: "MYTPP", singapore: "SGSIN", "tanjung priok": "IDJKT", jakarta: "IDJKT", "laem chabang": "THLCH", bangkok: "THBKK", "cat lai": "VNSGN", saigon: "VNSGN", "ho chi minh": "VNSGN", hcmc: "VNSGN", haiphong: "VNHPH", "hai phong": "VNHPH", manila: "PHMNL", colombo: "LKCMB", karachi: "PKKHI", chittagong: "BDCGP", chattogram: "BDCGP",
  sydney: "AUSYD", "port botany": "AUSYD", melbourne: "AUMEL", brisbane: "AUBNE", perth: "AUFRE", fremantle: "AUFRE", auckland: "NZAKL",
  durban: "ZADUR", "cape town": "ZACPT", capetown: "ZACPT", johannesburg: "ZAJNB", joburg: "ZAJNB", mombasa: "KEMBA", nairobi: "KENBO", "dar es salaam": "TZDAR", dar: "TZDAR", lagos: "NGLOS", apapa: "NGLOS", "tin can": "NGTIN", tema: "GHTEM", accra: "GHTEM", abidjan: "CIABJ", dakar: "SNDKR", lome: "TGLFW", cotonou: "BJCOO", douala: "CMDLA", luanda: "AOLAD", casablanca: "MACAS", "tanger med": "MAPTM", tangier: "MAPTM", algiers: "DZALG", tunis: "TNRDS", rades: "TNRDS", maputo: "MZMPM", "walvis bay": "NAWVB", djibouti: "DJJIB", "addis ababa": "ETADD", "port louis": "MUPLU",
  rotterdam: "NLRTM", antwerp: "BEANR", antwerpen: "BEANR", hamburg: "DEHAM", bremerhaven: "DEBRV", felixstowe: "GBFXT", southampton: "GBSOU", "london gateway": "GBLGP", london: "GBLGP", heathrow: "GBLHR", lhr: "GBLHR", liverpool: "GBLIV", "le havre": "FRLEH", marseille: "FRMRS", fos: "FRMRS", valencia: "ESVLC", algeciras: "ESALG", barcelona: "ESBCN", genoa: "ITGOA", genova: "ITGOA", "la spezia": "ITSPE", "gioia tauro": "ITGIT", piraeus: "GRPIR", athens: "GRPIR", koper: "SIKOP", gdansk: "PLGDN", gothenburg: "SEGOT", goteborg: "SEGOT", aarhus: "DKAAR", lisbon: "PTLIS", lisboa: "PTLIS", sines: "PTSIE", dublin: "IEDUB", constanta: "ROCND", "st petersburg": "RULED", novorossiysk: "RUNVS", frankfurt: "DEFRA", schiphol: "NLAMS-A", cdg: "FRCDG", paris: "FRCDG",
  "los angeles": "USLAX", la: "USLAX", "long beach": "USLGB", "new york": "USNYC", "new jersey": "USNYC", newark: "USNYC", nynj: "USNYC", savannah: "USSAV", houston: "USHOU", seattle: "USSEA", tacoma: "USTIW", oakland: "USOAK", norfolk: "USORF", charleston: "USCHS", miami: "USMIA", baltimore: "USBAL", chicago: "USCHI", jfk: "USJFK", ord: "USORD", vancouver: "CAVAN", montreal: "CAMTR", toronto: "CATOR", halifax: "CAHAL", "prince rupert": "CAPRR", manzanillo: "MXZLO", "lazaro cardenas": "MXLZC", veracruz: "MXVER", altamira: "MXATM", "mexico city": "MXMEX",
  colon: "PAMIT", balboa: "PABLB", caucedo: "DOCAU", kingston: "JMKIN", santos: "BRSSZ", "sao paulo": "BRSSZ", paranagua: "BRPNG", "buenos aires": "ARBUE", "san antonio": "CLSAI", valparaiso: "CLVAP", callao: "PECLL", lima: "PECLL", cartagena: "COCTG", buenaventura: "COBUN", guayaquil: "ECGYE", montevideo: "UYMVD",
};

export const ports: readonly Port[] = rows.map(([code, name, country, kind]) => ({ code, name, country, kind }));

const byCode = new Map(ports.map((p) => [p.code, p]));
export const portByCode = (code: string) => byCode.get(code.toUpperCase()) ?? null;

export const normalizePort = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/\p{M}|[.’'()]/gu, "").replace(/\s+/g, " ").trim();

const kindRank: Record<PortKind, number> = { sea: 0, air: 1, dry: 2 };

/** The gateways most Octopus shipments move through; they win ties on short queries. */
const major = new Set(["AEJEA", "SADMM", "SAJED", "QADOH", "KWKWI", "OMSOH", "BHKBS", "INNSA", "INMUN", "INMAA", "INCOK", "PKKHI", "BDCGP", "LKCMB",
  "CNSHA", "CNNGB", "CNSZX", "CNCAN", "HKHKG", "SGSIN", "MYPKG", "IDJKT", "THLCH", "VNSGN", "PHMNL", "KRPUS", "JPTYO", "AUSYD", "AUMEL", "NZAKL",
  "NLRTM", "BEANR", "DEHAM", "GBFXT", "GBSOU", "GBLGP", "FRLEH", "ESVLC", "ESALG", "ITGOA", "GRPIR", "PLGDN", "TRMER", "TRIST", "EGPSD", "MAPTM",
  "ZADUR", "KEMBA", "TZDAR", "NGLOS", "GHTEM", "CIABJ", "USLAX", "USLGB", "USNYC", "USSAV", "USHOU", "CAVAN", "CATOR", "MXZLO", "BRSSZ", "ARBUE", "CLSAI", "PECLL", "COCTG", "PAMIT"]);

/**
 * Ports matching a free-text query, best first. `country` (ISO-2) pins the
 * result to one country; `recent` codes float to the top while the query is
 * empty or they still match. Returns at most `limit` rows.
 */
export function portMatches(query: string, opts: { country?: string | null; recent?: readonly string[]; limit?: number } = {}): Port[] {
  const term = normalizePort(query);
  const cc = opts.country?.toUpperCase() || null;
  const limit = opts.limit ?? 8;
  const recent = (opts.recent ?? []).map((c) => byCode.get(c)).filter((p): p is Port => !!p && (!cc || p.country === cc));
  const inCountry = (p: Port) => !cc || p.country === cc;

  if (!term) {
    const seen = new Set(recent.map((p) => p.code));
    const rest = cc
      ? ports.filter((p) => inCountry(p) && !seen.has(p.code)).sort((a, b) => kindRank[a.kind] - kindRank[b.kind] || Number(major.has(b.code)) - Number(major.has(a.code)) || a.name.localeCompare(b.name))
      : [];
    return [...recent, ...rest].slice(0, limit);
  }

  const aliasHit = aliases[term] ? byCode.get(aliases[term]) : undefined;
  const scored: { p: Port; s: number }[] = [];
  for (const p of ports) {
    if (!inCountry(p)) continue;
    const name = normalizePort(p.name);
    const code = p.code.toLowerCase();
    let s = -1;
    if (aliasHit && aliasHit.code === p.code) s = 0;
    else if (name.startsWith(term)) s = 1;
    else if (code === term || code.replace(/-a$/, "") === term || code.slice(2).startsWith(term)) s = 2;
    else if (name.split(/[\s,/–-]+/).some((w) => w.startsWith(term))) s = 3;
    else if (name.includes(term)) s = 4;
    else if (term.length >= 3 && p.country.toLowerCase() === term.slice(0, 2) && term.length <= 3) s = 6;
    if (s < 0) continue;
    if (recent.some((r) => r.code === p.code)) s -= 0.5;
    if (major.has(p.code)) s -= 0.3;
    scored.push({ p, s: s + kindRank[p.kind] * 0.1 });
  }
  return scored.sort((a, b) => a.s - b.s || a.p.name.localeCompare(b.p.name)).slice(0, limit).map((x) => x.p);
}

/** Resolve a stored destination string ("Jebel Ali", "AEJEA", "Nhava Sheva (JNPT), Mumbai") to a port, if it is one we know. */
export function resolvePort(text: string | null | undefined): Port | null {
  if (!text) return null;
  const t = text.trim();
  return byCode.get(t.toUpperCase()) ?? byCode.get(aliases[normalizePort(t)] ?? "") ?? ports.find((p) => normalizePort(p.name) === normalizePort(t)) ?? null;
}

export const PORT_KIND_LABEL: Record<PortKind, string> = { sea: "Seaport", air: "Airport", dry: "Inland terminal" };

/** Recent ports live in one small localStorage key shared by every destination field. */
export const RECENT_PORTS_KEY = "ob_recent_ports";
export const RECENT_PORTS_MAX = 6;

"""Códigos oficiales INE de comunidades autónomas y provincias.

Fuente: INE, Relación de comunidades autónomas y provincias (códigos oficiales).
El código nacional del IGN (BDDAE) para un municipio es: "34" + CCAA + PROV + INE(5).
"""

CCAA = {
    "01": "Andalucía",
    "02": "Aragón",
    "03": "Asturias, Principado de",
    "04": "Balears, Illes",
    "05": "Canarias",
    "06": "Cantabria",
    "07": "Castilla y León",
    "08": "Castilla-La Mancha",
    "09": "Cataluña",
    "10": "Comunitat Valenciana",
    "11": "Extremadura",
    "12": "Galicia",
    "13": "Madrid, Comunidad de",
    "14": "Murcia, Región de",
    "15": "Navarra, Comunidad Foral de",
    "16": "País Vasco",
    "17": "Rioja, La",
    "18": "Ceuta",
    "19": "Melilla",
}

# provincia -> (nombre, ccaa)
PROVINCES = {
    "01": ("Araba/Álava", "16"),
    "02": ("Albacete", "08"),
    "03": ("Alicante/Alacant", "10"),
    "04": ("Almería", "01"),
    "05": ("Ávila", "07"),
    "06": ("Badajoz", "11"),
    "07": ("Balears, Illes", "04"),
    "08": ("Barcelona", "09"),
    "09": ("Burgos", "07"),
    "10": ("Cáceres", "11"),
    "11": ("Cádiz", "01"),
    "12": ("Castellón/Castelló", "10"),
    "13": ("Ciudad Real", "08"),
    "14": ("Córdoba", "01"),
    "15": ("Coruña, A", "12"),
    "16": ("Cuenca", "08"),
    "17": ("Girona", "09"),
    "18": ("Granada", "01"),
    "19": ("Guadalajara", "08"),
    "20": ("Gipuzkoa", "16"),
    "21": ("Huelva", "01"),
    "22": ("Huesca", "02"),
    "23": ("Jaén", "01"),
    "24": ("León", "07"),
    "25": ("Lleida", "09"),
    "26": ("Rioja, La", "17"),
    "27": ("Lugo", "12"),
    "28": ("Madrid", "13"),
    "29": ("Málaga", "01"),
    "30": ("Murcia", "14"),
    "31": ("Navarra", "15"),
    "32": ("Ourense", "12"),
    "33": ("Asturias", "03"),
    "34": ("Palencia", "07"),
    "35": ("Palmas, Las", "05"),
    "36": ("Pontevedra", "12"),
    "37": ("Salamanca", "07"),
    "38": ("Santa Cruz de Tenerife", "05"),
    "39": ("Cantabria", "06"),
    "40": ("Segovia", "07"),
    "41": ("Sevilla", "01"),
    "42": ("Soria", "07"),
    "43": ("Tarragona", "09"),
    "44": ("Teruel", "02"),
    "45": ("Toledo", "08"),
    "46": ("Valencia/València", "10"),
    "47": ("Valladolid", "07"),
    "48": ("Bizkaia", "16"),
    "49": ("Zamora", "07"),
    "50": ("Zaragoza", "02"),
    "51": ("Ceuta", "18"),
    "52": ("Melilla", "19"),
}

# Territorios con catastro foral (no cubiertos por los servicios de la DGC)
FORAL_REGIMES = {
    "31": "foral_navarra",  # Registro de la Riqueza Territorial de Navarra
    "01": "foral_araba",  # Catastro de Álava
    "20": "foral_gipuzkoa",  # Catastro de Gipuzkoa
    "48": "foral_bizkaia",  # Catastro de Bizkaia
}


def cadastre_regime(province_code: str) -> str:
    return FORAL_REGIMES.get(province_code, "comun")


def ign_national_code(ine_code: str) -> str:
    prov = ine_code[:2]
    ccaa = PROVINCES[prov][1]
    return f"34{ccaa}{prov}{ine_code}"


# Zonas de investigación activas desde el primer día (municipios capitales, NO provincias)
INITIAL_ACTIVE_MUNICIPALITIES = {
    "24089": "León",
    "27028": "Lugo",
}

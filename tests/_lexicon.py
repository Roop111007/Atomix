"""Common school/college chemistry formulas. tier 1 = very common, 2 = common, 3 = less common.
Format per line: formula | name | tier.  Unknown formulas are still accepted if chemically valid;
this list only gives the corrector a prior for what students usually write."""

_RAW = """
H2O|Water|1
H2O2|Hydrogen peroxide|1
H2|Hydrogen|1
O2|Oxygen|1
O3|Ozone|2
N2|Nitrogen|1
Cl2|Chlorine|1
Br2|Bromine|2
I2|Iodine|2
F2|Fluorine|2
HCl|Hydrochloric acid|1
HBr|Hydrobromic acid|2
HI|Hydroiodic acid|2
HF|Hydrofluoric acid|2
HNO3|Nitric acid|1
HNO2|Nitrous acid|2
H2SO4|Sulfuric acid|1
H2SO3|Sulfurous acid|2
H3PO4|Phosphoric acid|1
H3PO3|Phosphorous acid|3
H3PO2|Hypophosphorous acid|3
H2CO3|Carbonic acid|1
HClO|Hypochlorous acid|2
HClO3|Chloric acid|3
HClO4|Perchloric acid|2
H2S|Hydrogen sulfide|1
H2CrO4|Chromic acid|3
HCN|Hydrogen cyanide|3
CH3COOH|Acetic acid|1
HCOOH|Formic acid|2
H2C2O4|Oxalic acid|2
C6H8O7|Citric acid|3
NaOH|Sodium hydroxide|1
KOH|Potassium hydroxide|1
LiOH|Lithium hydroxide|2
Ca(OH)2|Calcium hydroxide|1
Mg(OH)2|Magnesium hydroxide|2
Ba(OH)2|Barium hydroxide|2
Al(OH)3|Aluminium hydroxide|2
Fe(OH)3|Iron(III) hydroxide|2
Fe(OH)2|Iron(II) hydroxide|2
Cu(OH)2|Copper(II) hydroxide|2
Zn(OH)2|Zinc hydroxide|3
NH3|Ammonia|1
NH4OH|Ammonium hydroxide|2
NH4Cl|Ammonium chloride|1
(NH4)2SO4|Ammonium sulfate|2
NH4NO3|Ammonium nitrate|2
(NH4)2CO3|Ammonium carbonate|3
NaCl|Sodium chloride|1
KCl|Potassium chloride|1
LiCl|Lithium chloride|3
CaCl2|Calcium chloride|1
MgCl2|Magnesium chloride|2
BaCl2|Barium chloride|1
AlCl3|Aluminium chloride|2
FeCl3|Iron(III) chloride|1
FeCl2|Iron(II) chloride|2
CuCl2|Copper(II) chloride|2
ZnCl2|Zinc chloride|2
AgCl|Silver chloride|1
PbCl2|Lead(II) chloride|2
HgCl2|Mercury(II) chloride|3
SnCl2|Tin(II) chloride|3
CoCl2|Cobalt(II) chloride|2
NiCl2|Nickel(II) chloride|3
NaBr|Sodium bromide|2
KBr|Potassium bromide|2
AgBr|Silver bromide|2
NaI|Sodium iodide|2
KI|Potassium iodide|1
AgI|Silver iodide|2
PbI2|Lead(II) iodide|1
NaF|Sodium fluoride|2
CaF2|Calcium fluoride|2
Na2SO4|Sodium sulfate|1
K2SO4|Potassium sulfate|2
CaSO4|Calcium sulfate|2
MgSO4|Magnesium sulfate|1
BaSO4|Barium sulfate|1
CuSO4|Copper(II) sulfate|1
FeSO4|Iron(II) sulfate|1
Fe2(SO4)3|Iron(III) sulfate|2
ZnSO4|Zinc sulfate|1
Al2(SO4)3|Aluminium sulfate|2
PbSO4|Lead(II) sulfate|2
Ag2SO4|Silver sulfate|3
NiSO4|Nickel(II) sulfate|3
MnSO4|Manganese(II) sulfate|3
CuSO4·5H2O|Copper(II) sulfate pentahydrate|2
MgSO4·7H2O|Epsom salt|3
FeSO4·7H2O|Green vitriol|3
CaSO4·2H2O|Gypsum|3
Na2CO3|Sodium carbonate|1
NaHCO3|Sodium bicarbonate|1
K2CO3|Potassium carbonate|2
CaCO3|Calcium carbonate|1
MgCO3|Magnesium carbonate|2
BaCO3|Barium carbonate|2
CuCO3|Copper(II) carbonate|2
ZnCO3|Zinc carbonate|3
FeCO3|Iron(II) carbonate|3
PbCO3|Lead(II) carbonate|3
Ca(HCO3)2|Calcium bicarbonate|3
NaNO3|Sodium nitrate|1
KNO3|Potassium nitrate|1
AgNO3|Silver nitrate|1
Pb(NO3)2|Lead(II) nitrate|1
Cu(NO3)2|Copper(II) nitrate|2
Ca(NO3)2|Calcium nitrate|2
Mg(NO3)2|Magnesium nitrate|2
Zn(NO3)2|Zinc nitrate|2
Fe(NO3)3|Iron(III) nitrate|2
Ba(NO3)2|Barium nitrate|2
Al(NO3)3|Aluminium nitrate|3
Hg(NO3)2|Mercury(II) nitrate|3
NaNO2|Sodium nitrite|3
Na3PO4|Sodium phosphate|2
Na2HPO4|Disodium hydrogen phosphate|3
NaH2PO4|Sodium dihydrogen phosphate|3
K3PO4|Potassium phosphate|3
Ca3(PO4)2|Calcium phosphate|2
(NH4)3PO4|Ammonium phosphate|3
AlPO4|Aluminium phosphate|3
Ag3PO4|Silver phosphate|3
Na2S|Sodium sulfide|2
FeS|Iron(II) sulfide|1
ZnS|Zinc sulfide|2
CuS|Copper(II) sulfide|2
PbS|Lead(II) sulfide|2
Ag2S|Silver sulfide|3
CdS|Cadmium sulfide|3
Na2S2O3|Sodium thiosulfate|2
KMnO4|Potassium permanganate|1
K2Cr2O7|Potassium dichromate|1
K2CrO4|Potassium chromate|2
Na2CrO4|Sodium chromate|3
KClO3|Potassium chlorate|2
KClO4|Potassium perchlorate|3
NaClO|Sodium hypochlorite|2
NaClO3|Sodium chlorate|3
KCN|Potassium cyanide|3
KSCN|Potassium thiocyanate|3
K3Fe(CN)6|Potassium ferricyanide|3
K4Fe(CN)6|Potassium ferrocyanide|3
Na2O|Sodium oxide|2
K2O|Potassium oxide|3
CaO|Calcium oxide|1
MgO|Magnesium oxide|1
BaO|Barium oxide|3
Al2O3|Aluminium oxide|1
Fe2O3|Iron(III) oxide|1
Fe3O4|Iron(II,III) oxide|2
FeO|Iron(II) oxide|2
CuO|Copper(II) oxide|1
Cu2O|Copper(I) oxide|2
ZnO|Zinc oxide|1
PbO|Lead(II) oxide|2
PbO2|Lead(IV) oxide|2
Pb3O4|Red lead|3
MnO2|Manganese dioxide|1
Mn2O3|Manganese(III) oxide|3
Cr2O3|Chromium(III) oxide|2
CrO3|Chromium trioxide|3
TiO2|Titanium dioxide|2
SiO2|Silicon dioxide|1
SnO2|Tin(IV) oxide|3
Ag2O|Silver oxide|2
HgO|Mercury(II) oxide|2
NiO|Nickel(II) oxide|3
CoO|Cobalt(II) oxide|3
V2O5|Vanadium pentoxide|3
CO|Carbon monoxide|1
CO2|Carbon dioxide|1
SO2|Sulfur dioxide|1
SO3|Sulfur trioxide|1
NO|Nitric oxide|1
NO2|Nitrogen dioxide|1
N2O|Nitrous oxide|2
N2O4|Dinitrogen tetroxide|2
N2O5|Dinitrogen pentoxide|3
P2O5|Phosphorus pentoxide|2
P4O10|Phosphorus pentoxide|3
P4|White phosphorus|3
S8|Sulfur|2
S|Sulfur|2
Cl2O|Dichlorine monoxide|3
ClO2|Chlorine dioxide|3
CH4|Methane|1
C2H6|Ethane|1
C2H4|Ethene|1
C2H2|Ethyne|1
C3H8|Propane|1
C3H6|Propene|2
C4H10|Butane|1
C4H8|Butene|2
C5H12|Pentane|2
C6H14|Hexane|2
C6H6|Benzene|1
C6H12|Cyclohexane|2
C7H8|Toluene|2
C8H18|Octane|2
CH3OH|Methanol|1
C2H5OH|Ethanol|1
C3H7OH|Propanol|2
CH3CHO|Ethanal|2
HCHO|Methanal|2
CH3COCH3|Propanone (acetone)|2
CH3COOC2H5|Ethyl ethanoate|2
CH3COONa|Sodium acetate|2
C6H12O6|Glucose|1
C12H22O11|Sucrose|1
C6H5OH|Phenol|2
C6H5NH2|Aniline|2
CH3NH2|Methylamine|2
CH3Cl|Chloromethane|2
CHCl3|Chloroform|2
CCl4|Carbon tetrachloride|2
CH2Cl2|Dichloromethane|2
C2H5Cl|Chloroethane|3
C2H5Br|Bromoethane|3
C2H5NH2|Ethylamine|3
(NH2)2CO|Urea|2
NH2CONH2|Urea|3
LiAlH4|Lithium aluminium hydride|2
NaBH4|Sodium borohydride|2
NaH|Sodium hydride|3
CaH2|Calcium hydride|3
CaC2|Calcium carbide|2
Al4C3|Aluminium carbide|3
CaCN2|Calcium cyanamide|3
Mg3N2|Magnesium nitride|2
Li3N|Lithium nitride|3
AlN|Aluminium nitride|3
Si3N4|Silicon nitride|3
SiC|Silicon carbide|3
SiCl4|Silicon tetrachloride|3
PCl3|Phosphorus trichloride|2
PCl5|Phosphorus pentachloride|2
PH3|Phosphine|2
AsH3|Arsine|3
SF6|Sulfur hexafluoride|3
BF3|Boron trifluoride|3
BCl3|Boron trichloride|3
B2H6|Diborane|3
B2O3|Boron trioxide|3
H3BO3|Boric acid|2
Na2B4O7|Borax|3
NaHSO4|Sodium hydrogen sulfate|2
NaHSO3|Sodium hydrogen sulfite|3
Na2SO3|Sodium sulfite|2
KHSO4|Potassium hydrogen sulfate|3
KHCO3|Potassium bicarbonate|3
KH2PO4|Potassium dihydrogen phosphate|3
NaClO4|Sodium perchlorate|3
K2S2O8|Potassium persulfate|3
(NH4)2Cr2O7|Ammonium dichromate|2
NH4NO2|Ammonium nitrite|3
NH4HCO3|Ammonium bicarbonate|3
NH4SCN|Ammonium thiocyanate|3
FeCl3·6H2O|Iron(III) chloride hexahydrate|3
CoCl2·6H2O|Cobalt(II) chloride hexahydrate|3
Na2CO3·10H2O|Washing soda|3
BaCl2·2H2O|Barium chloride dihydrate|3
CaCl2·6H2O|Calcium chloride hexahydrate|3
AuCl3|Gold(III) chloride|3
PtCl4|Platinum(IV) chloride|3
CrCl3|Chromium(III) chloride|3
MnCl2|Manganese(II) chloride|3
Na2O2|Sodium peroxide|2
BaO2|Barium peroxide|3
CaO2|Calcium peroxide|3
KO2|Potassium superoxide|3
Fe|Iron|1
Cu|Copper|1
Zn|Zinc|1
Mg|Magnesium|1
Al|Aluminium|1
Na|Sodium|1
K|Potassium|1
Ca|Calcium|1
Ag|Silver|1
Au|Gold|1
Pb|Lead|1
Hg|Mercury|1
C|Carbon|1
Si|Silicon|2
Li|Lithium|2
Sn|Tin|2
Ni|Nickel|2
Cr|Chromium|2
Mn|Manganese|2
Ti|Titanium|3
Co|Cobalt|2
Cd|Cadmium|3
Br|Bromine atom|3
Pt|Platinum|3
He|Helium|2
Ne|Neon|2
Ar|Argon|2
SO4|Sulfate ion|2
NO3|Nitrate ion|2
CO3|Carbonate ion|2
PO4|Phosphate ion|2
OH|Hydroxide ion|2
NH4|Ammonium ion|2
HCO3|Hydrogen carbonate ion|2
HSO4|Hydrogen sulfate ion|2
ClO3|Chlorate ion|3
MnO4|Permanganate ion|2
Cr2O7|Dichromate ion|2
CrO4|Chromate ion|3
H3O|Hydronium ion|2
"""

LEXICON = []
for _line in _RAW.strip().splitlines():
    _f, _n, _t = _line.split("|")
    LEXICON.append((_f.strip(), _n.strip(), int(_t)))

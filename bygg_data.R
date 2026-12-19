# Bygger data.json til nettversjonen (index.html + motor.js):
#  - ukentlige, utbyttejusterte kurser fra Yahoo Finance fra 2008, og daglige kurser det siste året
#  - fond i dollar (ACWI, SPY) regnes om til kroner med USD/NOK; «valutasikret» globalt fond er ACWI i dollar
#  - styringsrenten uke for uke og et syntetisk rentefond fra Norges Banks åpne API
#
# Kjør på nytt for ferske kurser:
#   cd ~/claude-kurs/aksje-optimalisering/web && Rscript bygg_data.R
# og be Claude publisere data.json på nytt. (UT=fil Rscript bygg_data.R skriver til en annen fil.)

suppressMessages({ library(httr2); library(jsonlite) })

START <- as.Date("2008-01-01")   # dekker finanskrisen; eldre data brukes ikke
MIN_AAR <- 3          # aksjer med kortere historikk enn dette tas ikke med

fond <- list(
  list(id = "GLOBAL", sym = "ACWI",   usd = TRUE,  navn = "Globalt indeksfond",
       beskr = "Følger MSCI ACWI: store og mellomstore selskaper i over 40 land. Målt i kroner."),
  list(id = "USA",    sym = "SPY",    usd = TRUE,  navn = "USA-indeksfond",
       beskr = "Følger S&P 500: de 500 største selskapene i USA. Målt i kroner."),
  list(id = "NORGE",  sym = "OBX.OL", usd = FALSE, navn = "Norsk indeksfond",
       beskr = "Følger OBX: de 25 mest omsatte aksjene på Oslo Børs, med utbytte."),
  list(id = "GLOBAL_H", sym = "ACWI", usd = FALSE, navn = "Globalt indeksfond, valutasikret",
       beskr = "Samme globale fond, men sikret mot svingninger i dollarkursen. Anslått fra kursen i dollar.")
)

aksjer <- read.csv(text = "
id,navn,sektor
EQNR,Equinor,Olje og gass
AKRBP,Aker BP,Olje og gass
VAR,Vår Energi,Olje og gass
DNO,DNO,Olje og gass
SUBC,Subsea 7,Oljeservice
AKSO,Aker Solutions,Oljeservice
TGS,TGS,Oljeservice
BORR,Borr Drilling,Oljeservice
ODL,Odfjell Drilling,Oljeservice
DNB,DNB Bank,Bank og finans
MING,SpareBank 1 SMN,Bank og finans
SB1NO,SpareBank 1 Sør-Norge,Bank og finans
NONG,SpareBank 1 Nord-Norge,Bank og finans
SPOL,SpareBank 1 Østlandet,Bank og finans
PARB,Pareto Bank,Bank og finans
ABG,ABG Sundal Collier,Bank og finans
GJF,Gjensidige Forsikring,Forsikring
STB,Storebrand,Forsikring
PROT,Protector Forsikring,Forsikring
MOWI,Mowi,Sjømat
SALM,SalMar,Sjømat
LSG,Lerøy Seafood,Sjømat
BAKKA,Bakkafrost,Sjømat
AUSS,Austevoll Seafood,Sjømat
FRO,Frontline,Shipping
WAWI,Wallenius Wilhelmsen,Shipping
HAFNI,Hafnia,Shipping
MPCC,MPC Container Ships,Shipping
BWLPG,BW LPG,Shipping
SNI,Stolt-Nielsen,Shipping
WWI,Wilh. Wilhelmsen,Shipping
HAUTO,Höegh Autoliners,Shipping
KOG,Kongsberg Gruppen,Industri
TOM,Tomra Systems,Industri
HEX,Hexagon Composites,Industri
VEI,Veidekke,Bygg og anlegg
AFG,AF Gruppen,Bygg og anlegg
NOD,Nordic Semiconductor,Teknologi
AUTO,AutoStore,Teknologi
KIT,Kitron,Teknologi
ATEA,Atea,Teknologi
BOUV,Bouvet,Teknologi
NORBT,Norbit,Teknologi
PEXIP,Pexip,Teknologi
VEND,Vend Marketplaces,Teknologi
NHY,Norsk Hydro,Råvarer
YAR,Yara International,Råvarer
BRG,Borregaard,Råvarer
ELK,Elkem,Råvarer
NSKOG,Norske Skog,Råvarer
ORK,Orkla,Forbruk og handel
EPR,Europris,Forbruk og handel
KID,Kid,Forbruk og handel
SATS,Sats,Forbruk og handel
TEL,Telenor,Telekom
ENTRA,Entra,Eiendom
NEL,Nel,Fornybar energi
SCATC,Scatec,Fornybar energi
MEDI,Medistim,Helse
AKER,Aker,Investeringsselskap
BONHR,Bonheur,Investeringsselskap
NAS,Norwegian Air Shuttle,Transport
", strip.white = TRUE)

# ---- Henting -----------------------------------------------------------------------------
cache <- new.env()
hent <- function(sym) {
  if (!is.null(cache[[sym]])) return(cache[[sym]])
  url <- sprintf("https://query2.finance.yahoo.com/v8/finance/chart/%s?interval=1d&period1=%d&period2=%d",
                 utils::URLencode(sym, reserved = TRUE), as.integer(as.POSIXct(START)), as.integer(Sys.time()) + 86400)
  js <- request(url) |> req_user_agent("Mozilla/5.0") |> req_timeout(30) |> req_retry(max_tries = 3) |>
    req_perform() |> resp_body_json(simplifyVector = TRUE)
  r <- js$chart$result
  ts <- r$timestamp[[1]]
  adj <- tryCatch(r$indicators$adjclose[[1]]$adjclose[[1]], error = function(e) NULL)
  px <- if (!is.null(adj) && length(adj) == length(ts)) adj else r$indicators$quote[[1]]$close[[1]]
  tz <- r$meta$exchangeTimezoneName; if (is.null(tz)) tz <- "Europe/Oslo"
  d <- data.frame(dato = as.Date(as.POSIXct(ts, origin = "1970-01-01", tz = tz)), kurs = as.numeric(px))
  # faktor: kursen med utbytte delt på kursen uten. Den vokser hver gang det betales utbytte.
  cl <- as.numeric(r$indicators$quote[[1]]$close[[1]])
  d$faktor <- if (length(cl) == nrow(d)) d$kurs / cl else NA_real_
  d <- d[!is.na(d$kurs) & d$kurs > 0, ]
  d <- d[!duplicated(d$dato, fromLast = TRUE), ]
  cache[[sym]] <- d
  d
}

# Norges Bank (åpent API): daglige renter i prosent
norges_bank <- function(serie, fra = START - 40) {
  url <- sprintf("https://data.norges-bank.no/api/data/%s?format=csv&startPeriod=%s&locale=en", serie, format(fra))
  txt <- request(url) |> req_timeout(60) |> req_retry(max_tries = 3) |> req_perform() |> resp_body_string()
  x <- read.csv(text = txt, sep = ";", stringsAsFactors = FALSE)
  d <- data.frame(dato = as.Date(x$TIME_PERIOD), verdi = as.numeric(x$OBS_VALUE))
  d[!is.na(d$verdi), ]
}

# Fredag i samme uke (lørdag/søndag hører til fredagen før)
fredag <- function(d) {
  wd <- as.POSIXlt(d)$wday
  d + ifelse(wd == 6, -1, ifelse(wd == 0, -2, 5 - wd))
}

ukentlig <- function(d) {
  d$uke <- fredag(d$dato)
  d <- d[order(d$dato), ]
  d[!duplicated(d$uke, fromLast = TRUE), c("uke", "kurs")]
}

# Fjerner enkeltuker med åpenbare datafeil: et stort hopp som reverseres uka etter.
rens <- function(p, navn) {
  r <- p[-1] / p[-length(p)] - 1
  bad <- which(!is.na(r[-length(r)]) & !is.na(r[-1]) &
               ((r[-length(r)] > 0.6 & r[-1] < -0.35) | (r[-length(r)] < -0.4 & r[-1] > 0.6))) + 1
  if (length(bad)) { message("  retter ", length(bad), " uke(r) i ", navn); p[bad] <- NA }
  p
}

locf <- function(x) { # fyller hull etter første observasjon
  idx <- cumsum(!is.na(x)); keep <- idx > 0
  v <- x[!is.na(x)]; out <- rep(NA_real_, length(x)); out[keep] <- v[idx[keep]]; out
}

# Verdi på hver dato i 'datoer': siste kjente verdi på eller før datoen
paa_datoer <- function(d, datoer, kol = "kurs") {
  d <- d[order(d$dato), ]
  i <- findInterval(as.numeric(datoer), as.numeric(d$dato))
  out <- rep(NA_real_, length(datoer)); out[i > 0] <- d[[kol]][i[i > 0]]; out
}

# Yahoo har enkeltdager med feil i USD/NOK (f.eks. 20.03.2020: 7,74 mellom 10,78 og 11,76).
# Dager som avviker mer enn 7 % fra medianen av de fem nærmeste dagene fjernes.
rens_fx <- function(d) {
  d <- d[d$kurs > 4 & d$kurs < 15, ]
  med <- stats::runmed(d$kurs, 5, endrule = "keep")
  feil <- abs(d$kurs / med - 1) > 0.07
  if (any(feil)) message("  fjerner ", sum(feil), " feil dag(er) i USD/NOK: ", paste(format(d$dato[feil]), collapse = ", "))
  d[!feil, ]
}

message("Henter USD/NOK ...")
fx_d <- rens_fx(hent("NOK=X"))

# Daglig serie i kroner for et verdipapir
daglig_nok <- function(f) {
  d <- hent(f$sym)
  if (isTRUE(f$usd)) {
    d$kurs <- d$kurs * paa_datoer(fx_d, d$dato)
    d <- d[!is.na(d$kurs), ]
  }
  d
}

# Historisk utbytte i andel av kursen: snitt per år i hele perioden, og de siste tolv månedene
utbytte <- function(d) {
  d <- d[is.finite(d$faktor) & d$faktor > 0, ]
  if (nrow(d) < 250) return(NULL)
  n <- nrow(d); aar <- as.numeric(d$dato[n] - d$dato[1]) / 365.25
  for12 <- paa_datoer(d, d$dato[n] - 365, "faktor")
  round(c((d$faktor[n] / d$faktor[1])^(1 / aar) - 1, d$faktor[n] / for12 - 1), 4)
}

alle <- list()
for (f in fond) {
  message("Henter ", f$sym, " (", f$id, ") ...")
  d <- daglig_nok(f)
  alle[[f$id]] <- list(meta = list(t = "fond", id = f$id, navn = f$navn, sektor = "Fond", beskr = f$beskr, kilde = f$sym), d = d)
}
for (i in seq_len(nrow(aksjer))) {
  a <- aksjer[i, ]; sym <- paste0(a$id, ".OL")
  message("Henter ", sym, " ...")
  d <- tryCatch(hent(sym), error = function(e) NULL)
  if (is.null(d) || nrow(ukentlig(d)) < 52 * MIN_AAR) { message("  hopper over ", a$id, " (for lite data)"); next }
  alle[[a$id]] <- list(meta = list(t = "aksje", id = a$id, navn = a$navn, sektor = a$sektor, kilde = sym), d = d)
}

# ---- Renter fra Norges Bank: sparekonto (styringsrenten) og et rentefond -------------------
message("Henter renter fra Norges Bank ...")
kpra <- norges_bank("IR/B.KPRA.SD.R")
gbon <- tryCatch(norges_bank("GOVT_GENERIC_RATES/B.3Y.GBON."), error = function(e) kpra[0, ])
DURASJON <- 2.8   # omtrentlig rentefølsomhet for et fond med treårige statsobligasjoner
PAASLAG_FOR_2019 <- 0.3  # før 2019 finnes ikke serien; da anslås renten som styringsrenten + 0,3 prosentpoeng
bd <- sort(unique(c(kpra$dato, gbon$dato)))
y_kp <- paa_datoer(setNames(kpra, c("dato", "kurs")), bd)
y_3 <- rep(NA_real_, length(bd)); if (nrow(gbon)) y_3[bd >= min(gbon$dato)] <- paa_datoer(setNames(gbon, c("dato", "kurs")), bd[bd >= min(gbon$dato)])
idx <- numeric(length(bd)); idx[1] <- 100
for (t in 2:length(bd)) {
  dt <- as.numeric(bd[t] - bd[t - 1]) / 365
  r <- if (!is.na(y_3[t]) && !is.na(y_3[t - 1])) y_3[t - 1] / 100 * dt - DURASJON * (y_3[t] - y_3[t - 1]) / 100
       else (y_kp[t - 1] + PAASLAG_FOR_2019) / 100 * dt
  idx[t] <- idx[t - 1] * (1 + r)
}
rente_d <- data.frame(dato = bd, kurs = idx)
rente_d <- rente_d[rente_d$dato >= START, ]
alle[["RENTE"]] <- list(meta = list(t = "rente", id = "RENTE", navn = "Rentefond (statsobligasjoner)", sektor = "Rentefond",
  beskr = "Norske statsobligasjoner med rundt tre års løpetid. Svinger lite, men faller når rentene stiger.",
  kilde = "Norges Bank, 3-årig statsobligasjon"), d = rente_d)

# ---- Felles kalendere -----------------------------------------------------------------------
siste_dag <- max(alle[["NORGE"]]$d$dato)          # siste handelsdag på Oslo Børs
siste <- fredag(siste_dag)
uker <- seq(fredag(START), siste, by = "week")
dager <- alle[["NORGE"]]$d$dato; dager <- dager[dager >= as.Date("2025-11-13")]   # daglige kurser fra fast dato, så «Min portefølje» beholder historikken

linjer <- character()
for (id in names(alle)) {
  x <- alle[[id]]
  w <- ukentlig(x$d)
  p <- rep(NA_real_, length(uker)); m <- match(w$uke, uker); p[m[!is.na(m)]] <- w$kurs[!is.na(m)]
  p <- locf(rens(p, id))
  if (sum(!is.na(p)) < 52 * MIN_AAR) next
  dd <- paa_datoer(x$d, dager)
  dd[dager < min(x$d$dato)] <- NA
  u <- if (is.null(x$d$faktor) || id == "NORGE") NULL else utbytte(x$d)   # OBX har utbytte bakt inn fra før
  rec <- c(x$meta, if (!is.null(u)) list(u = u), list(p = signif(p, 6), d = signif(dd, 6)))
  linjer <- c(linjer, toJSON(rec, auto_unbox = TRUE, na = "null", digits = NA))
}
rente_uke <- round(paa_datoer(setNames(kpra, c("dato", "kurs")), uker), 3)
y3_naa <- if (nrow(gbon)) tail(gbon$verdi, 1) else NA
meta <- toJSON(list(t = "meta", oppdatert = format(siste_dag), hentet = format(Sys.Date()),
                    kilde = "Yahoo Finance, utbyttejusterte sluttkurser; Norges Bank for renter",
                    uker = format(uker), dager = format(dager), styringsrente = rente_uke,
                    rente3 = y3_naa, rente3_dato = if (nrow(gbon)) format(max(gbon$dato)) else NA,
                    rente3_fra = if (nrow(gbon)) format(min(gbon$dato)) else NA),
               auto_unbox = TRUE, na = "null", digits = NA)
alle_linjer <- c(meta, linjer)
ut <- Sys.getenv("UT", "data.json")
writeLines(c("[", paste0(alle_linjer, c(rep(",", length(alle_linjer) - 1), "")), "]"), ut, useBytes = TRUE)
message(sprintf("Skrev %s: %d verdipapirer, %d uker (%s til %s), %d dager, %.0f kB",
                ut, length(linjer), length(uker), format(min(uker)), format(siste_dag), length(dager), file.size(ut) / 1024))

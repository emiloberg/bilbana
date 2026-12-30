# Varvräknaren

En webbapp för en klassisk bilbana med två banor. Lägg telefonen ovanför banan så att kameran
ser mållinjen. Appen räknar ner till start, avslöjar tjuvstarter, räknar varven och ropar ut
vinnaren.

## Kom igång

1. Lägg telefonen stadigt i porträttläge, med bakkameran mot mållinjen. Ha bra ljus och ljudet på.
2. Öppna sidan och tryck **Starta kameran**. Tillåt kameran.
3. Dra ruta 1 och 2 så att de ligger över mållinjen, en på varje bana. Dra i den vita pricken för
   att ändra storlek. Den streckade rutan ska ligga på den sida bilarna kommer ifrån.
4. Kör några varv. Rutan blinkar och det piper för varje bil. Tryck **Klart** när det stämmer.
5. Välj antal varv, ställ bilarna bakom linjen och tryck **Starta**.

Tips: lås skärmen i porträttläge, så att bilden inte vrids när telefonen ligger ner.

Kamerabilden lämnar aldrig telefonen.

## Utveckling

Ren HTML, CSS och JavaScript utan byggsteg. `npm test` kör testerna (Node 22 eller senare).
Testerna mot den riktiga filmen hoppas över om filmen inte finns lokalt.

# Macrolytics

Planer posiłków w Next.js. Dane konta przechowywane są w PostgreSQL Neon, a logowanie obsługuje Neon Managed Better Auth. Sekcja „Do rozplanowania” przechowuje posiłki nieprzypisane do dnia i nie jest wliczana do bilansu. Planer zapisuje zmiany automatycznie; niezapisana kopia jest przechowywana w przeglądarce osobno dla każdego konta.

**Przed publikacją:** `npm audit --omit=dev` zgłasza nierozwiązane ostrzeżenia high i critical w drzewie zależności Neon Auth/Better Auth oraz Zod. Nie wdrażaj aplikacji publicznie, dopóki nie zostaną ocenione i usunięte. Integracja z prawdziwym Neon i izolacja kont wymagają osobnego sprawdzenia po konfiguracji.

## Konfiguracja Neon

1. Utwórz projekt w [Neon](https://console.neon.tech/) i włącz Managed Better Auth. W ustawieniach Auth włącz logowanie e-mailem i hasłem i skonfiguruj adresy aplikacji oraz wysyłanie wiadomości wymaganych do weryfikacji kont.
2. W SQL Editorze projektu uruchom zawartość `schema.sql`.
3. Utwórz lokalnie plik `.env.local` (nie udostępniaj go ani nie dodawaj do repozytorium):

```env
DATABASE_URL=pooled_connection_string_z_Neon
NEON_AUTH_BASE_URL=adres_Auth_z_Neon
NEON_AUTH_COOKIE_SECRET=losowy_sekret_co_najmniej_32_znaki
```

Wygeneruj sekret poleceniem `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Użyj połączenia z włączonym poolingiem. Wartości są wyłącznie po stronie serwera.

4. Uruchom `npm install`, a następnie `npm run dev`. Otwórz `http://localhost:3000`.

## Vercel

Zaimportuj repozytorium do Vercel, ustaw katalog główny na ten projekt, a następnie dodaj trzy powyższe zmienne środowiskowe w ustawieniach projektu (osobno dla Production i odpowiednich środowisk Preview). W Neon Auth ustaw produkcyjny adres i zaufane adresy aplikacji. Wdróż projekt ponownie po zmianie zmiennych i sprawdź rejestrację, logowanie i zapis na dwóch kontach. Nie wklejaj sekretów do kodu ani do rozmowy.

Neon Free wybudza bazę automatycznie po bezczynności, lecz obowiązują limity zasobów. Sprawdź bieżący cennik przed publikacją. Dane o posiłkach mogą być danymi wrażliwymi: przed udostępnieniem aplikacji innym osobom zadbaj m.in. o politykę prywatności, usuwanie kont i kopie zapasowe.

## Obsługa

W zakładce „Posiłki” dodaj posiłek do sekcji „Do rozplanowania”; kliknięcie jego nazwy pozwala go edytować. Wyszukuj po nazwie, notatce lub składniku i oznaczaj ulubione, aby szybko filtrować listę. Przeciągnij posiłek do jednej z czterech kategorii dnia lub przed inny posiłek. Trzymając posiłek lewym przyciskiem myszy, przewijaj dni kółkiem myszy albo przytrzymaj go przy górnej lub dolnej krawędzi widocznej listy. Escape anuluje przeciąganie. Przycisk „Powiel” tworzy kopię posiłku w tym samym dniu i kategorii lub w sekcji „Do rozplanowania”. Przycisk kosza na posiłku albo przeciągnięcie go do kosza w nagłówku usuwa go bez potwierdzenia. Na dużym ekranie lista dni przewija się osobno, a podsumowanie pozostaje pod nią. Wybierz dzień w planerze lub na wykresie, aby porównać jego posiłki z celami w panelu „Cele dnia”. Linia na wykresie pokazuje cel kalorii wybranego dnia. Średnie w podsumowaniu obejmują wyłącznie dni z posiłkami. Typy aktywności i podsumowanie wybranego dnia są dostępne pod podsumowaniem tygodnia.

Wartości kalorii są widoczne nad słupkami wszystkich dni. Kolorowe części słupków pokazują ilości makroskładników w gramach, jeśli jest na nie wystarczająco dużo miejsca. Najedź na słupek wykresu lub wybierz go klawiaturą, aby zobaczyć także ilości dla małych segmentów oraz procentowy udział białka, węglowodanów i tłuszczu w kaloriach z makroskładników (odpowiednio 4, 4 i 9 kcal/g). Na ekranie dotykowym wybierz dzień, aby zobaczyć jego wartości i podział w panelu „Cele dnia”.

Podczas zapisywania dodanego, edytowanego lub przeniesionego posiłku przy jego nazwie widać wskaźnik. W razie błędu pojawia się oznaczenie niezapisanego posiłku i komunikat umożliwiający ponowienie zapisu.

W formularzu posiłku można wpisać wartości ręcznie albo zaznaczyć „Sumuj posiłek ze składników”. Dla każdego składnika podaj gramaturę porcji i wartości na 100 g; aplikacja przelicza wartości porcji i sumuje je dla całego posiłku. Puste kalorie na 100 g lub zero są liczone z makro. Wartości w polach są zaokrąglane do wyświetlenia; obliczenia zachowują pełną dokładność. Starsze składniki bez zapisanej wagi zachowują wartości dla porcji. Aby zmienić jej gramaturę, najpierw podaj wagę wcześniejszej porcji, a aplikacja przeliczy jej wartości na 100 g. Jeśli wcześniejsza waga nie jest znana, wybierz ręczne wpisanie wartości na 100 g i nowej gramatury. Składniki są zapisywane z posiłkiem; zapis w trybie ręcznym usuwa składniki tej kopii. W zakładce „Posiłki” identyczne nazwy, typy i wartości są grupowane w jednym wierszu. Rozwiń kopie, aby wybrać konkretną pozycję do edycji lub usunięcia. Przycisk „Edytuj wszystkie” lub pole „Zapisz we wszystkich kopiach” zmienia całą grupę: nadpisuje także jej notatki i składniki, zachowując położenie każdej kopii. Posiłki o innych wartościach albo typach tworzą osobne grupy.

Przy każdym dniu lub w panelu „Cele dnia” wybierz cel niestandardowy, treningowy albo odpoczynku. Cele niestandardowe edytuje się osobno dla każdego dnia i pozostają zachowane przy przełączaniu. Cele treningowy i odpoczynku są powiązane z szablonami: można je edytować bezpośrednio w panelu „Cele dnia” albo po rozwinięciu „Szablony celów treningowych i nietreningowych”. Zmiana szablonu aktualizuje wszystkie przypisane do niego dni. Dotychczasowe cele dni pozostają bez zmian jako cele niestandardowe, dopóki nie wybierzesz szablonu. Panel pokazuje wykonanie celu oraz brakującą lub przekroczoną ilość; cel równy zero jest traktowany jako nieustalony. Wybór szablonu ustawia też typ aktywności dnia, ale zmiana typu aktywności w podsumowaniu tygodnia nie zmienia celu. Cele powtarzają się co tydzień.

W panelu monitorowania wagi zapisuj pomiary z datą i ustaw wagę docelową, opcjonalnie z terminem. Postęp jest porównywany z ostatnim pomiarem, a cel jest zaznaczony na wykresie. Zapis dla tej samej daty aktualizuje poprzednią wartość; w jednym tygodniu można zapisać więcej pomiarów. Panel porównuje ostatni pomiar bieżącego tygodnia z ostatnim pomiarem poprzedniego tygodnia, a historia pokazuje różnice względem poprzedniego pomiaru, także gdy między pomiarami są przerwy. Wykres pokazuje całą historię; wskaż punkt myszą, klawiaturą lub dotykiem, aby zobaczyć jego datę i wagę. Przy długiej historii część punktów jest ukryta dla czytelności, ale wszystkie pomiary pozostają na linii i w historii. Przycisk „Importuj historię” zastępuje tylko pomiary z pliku JSON zawierającego tablicę obiektów `{ "date": "RRRR-MM-DD", "weight": liczba_w_kg }`. Starsze wpisy tygodniowe bez daty pomiaru zachowują datę poniedziałku zapisaną wcześniej. Dane wagi i cel są zapisywane z planerem na koncie i uwzględniane w eksporcie oraz kopii lokalnej; reset planera zachowuje je.

Starsze posiłki bez typu są pokazywane w kategorii „Dodatki”; można zmienić typ przez edycję lub przeniesienie. Import zastępuje cały planer i historię wagi, także gdy starszy plik nie zawiera pomiarów. Konflikt zapisu między urządzeniami nie nadpisuje danych w chmurze: odśwież stronę, a następnie świadomie przywróć lub odrzuć lokalną kopię. Lokalna kopia nie zastępuje kopii zapasowej.

W widoku planera możesz też kliknąć „Dodaj” w pustym polu (lub „+” przy porze) i utworzyć posiłek albo wybrać zapisany: posiłek z „Do rozplanowania” jest przenoszony do dnia, a zaplanowany już gdzie indziej — kopiowany. Po usunięciu posiłku i po resecie planera przez 8 sekund (lub do następnej zmiany) dostępny jest przycisk „Cofnij”. Po wybraniu nazwy składnika użytego wcześniej puste pola wartości na 100 g wypełniają się same. Przy celu wagi widać, ile zostało do zrzucenia lub przybrania. „Nie pamiętam hasła” na ekranie logowania wysyła kod na e-mail i pozwala ustawić nowe hasło.

## Kontrola

`npm run lint` oraz `npm run build`. Testy planera: `node --test --experimental-strip-types tests\*.test.mjs` (Node.js 22). Po skonfigurowaniu prawdziwego projektu Neon należy dodatkowo sprawdzić pełny przepływ kont oraz izolację danych użytkowników.

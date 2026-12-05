# Story-Autorenwerkzeuge

Bezug: SDK §5.4.4.1 (strukturierte Bearbeitung) und §5.4.4.2 (Kapitel-, Szenen-, Figuren- und Dialogkontext).

**Ein Besuch** wird über Kapitel + Szene ausgewählt. Die Szene verweist auf eine Location. Zwei Szenen können dieselbe Location verwenden und unterschiedliche Ereignisse auslösen. Dieselbe Szenenreferenz in zwei Kapitel-Listen bezeichnet dagegen genau *eine* gemeinsame Definition. Die jeweils zulässigen Ausgänge und Zustandsverweise prüft die Engine im Kapitelkontext.

| Änderung | Zuständige Dateien in `app/story/` |
|---|---|
| Rohdaten einer gespeicherten Revision lesen; Namen und Einsatzorte abfragen | `book.js`, `names.js` |
| Änderungsmenge, Basis-Hashes, kollisionsfreie Referenzen und Textschlüssel verwalten | `change-set.js` |
| Kapitel, Einstieg, Szenenzuordnung; Schauplatz; Figur und Auftritt; Interaktion | `chapters.js`, `places.js`, `figures.js`, `encounters.js` |
| Eingabefelder und Layout eines Dialogs ändern | `form.js`, `chapter-forms.js`, `place-form.js`, `figure-forms.js` |
| Katalog und Navigation; Dialog öffnen und zur geänderten Szene zurückkehren | `library-view.js`, `library.js`; Anbindung an `../workbench.js` |

Ein Formular hält seine ursprüngliche `StoryBook`-Revision bis zum Schließen. Die Fachoperation bearbeitet Kopien der **rohen** Projektdefinitionen, also keine durch die Engine bereits expandierten Objektvorlagen. Beim Speichern bündelt `ChangeSet.commit()` die Änderungen für das bestehende `prepare` → Engine-Validierung → `commit`. Neue Dateien haben `base: null`. Eine unregistrierte Datei im Zielpfad oder eine konkurrierende Änderung wird nicht überschrieben. **Abbrechen** führt keine Schreiboperation aus.

**Beispiel Figur übernehmen:** Benötigte grafische Eigenschaften gehen in `entity.template`. Die lokale Objekt-ID und lokale Aktionen bleiben in der Szene; `scene.objects[i].entity` verbindet sie mit der Vorlage. So funktionieren auch bestehende Animationsevents mit Ziel-ID weiter. Ein neuer Auftritt verwendet dieselbe Vorlage. Eine lokale Aktion überschreibt nur `action`; ein neu geschriebenes Gespräch bekommt eine eigene registrierte Dialogdefinition, Textschlüssel und Sprechrolle bzw. einen Verweis auf eine gewählte Rolle.

`tests/story.py` prüft diesen Weg einschließlich Kapitelzuordnung, Konflikt und tatsächlicher Interaktion im exportierten Spiel. Standard ist ein kleines Testprojekt. Mit `STUDIO_WL_SAMPLE=/pfad/zum/wl/web/content` verwendet der Test eine **temporäre Kopie** des WL-Intros. Anforderungen an verzweigte Dialoggraphen, Inventar- und Zieldefinitionen gehen über diese Formulare hinaus; sie bleiben in den Dateiwerkzeugen zugänglich.

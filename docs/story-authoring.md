# Story-Autorenwerkzeuge

Bezug: SDK §5.4.4.1 (strukturierte Bearbeitung) und §5.4.4.2 (Kapitel-, Szenen-, Figuren- und Dialogkontext).

**Ein Besuch** wird über Kapitel + Szene ausgewählt. Die Szene verweist auf eine Location. Zwei Szenen können dieselbe Location verwenden und unterschiedliche Ereignisse auslösen. Dieselbe Szenenreferenz in zwei Kapitel-Listen bezeichnet dagegen genau *eine* gemeinsame Definition. Die jeweils zulässigen Ausgänge und Zustandsverweise prüft die Engine im Kapitelkontext.

| Änderung | Zuständige Dateien in `app/story/` |
|---|---|
| Rohdaten einer gespeicherten Revision lesen; Namen und Einsatzorte abfragen | `book.js`, `names.js` |
| Änderungsmenge, Basis-Hashes, kollisionsfreie Referenzen und Textschlüssel verwalten | `change-set.js` |
| Kapitel, Einstieg, Szenenzuordnung; Schauplatz; Figur und Auftritt; Interaktion und Besitz | `chapters.js`, `places.js`, `figures.js`, `encounters.js`, `inventory.js` |
| Eingabefelder und Layout eines Dialogs ändern | `form.js`, `chapter-forms.js`, `place-form.js`, `figure-forms.js` |
| Gemeinsame Sammlungsansicht, Formularlebenszyklus und Speichern | `library-view.js`, `library.js`; Anbindung an `../workbench.js` |

**Editoren:** `app/editors/navigation.js` definiert die neun öffentlichen Editoradressen für den Wähler und für `?workspace=…`. `catalog.js` ordnet den Sammlungen Fachmodule, Untergruppen und Formulare zu. `app/workbench.js` wechselt Arbeitsfläche, Seitenleiste und kontextbezogene Eigenschaften gemeinsam. Ein Rücksprung merkt sich je nach Ursprung Kapitel und Szene samt Auftritt, Datensatz und Unteransicht oder Medium. Animationen sind eine Unteransicht von Medien; Projektwerkzeuge sind über die Menüs erreichbar.

**Browserverlauf:** `app/workspace-history.js` trägt erfolgreiche Ansichtswechsel ein. Zurück, Vorwärts und Direktadressen öffnen die Ansicht über dieselbe Navigation wie der Editorwähler. Ein Eintrag beschreibt die Auswahl anhand von Projektkennungen, nicht den Inhalt eines Entwurfs. Formulare oder Speicherbefehle werden beim Zurückgehen nicht erneut ausgeführt.

**Kapiteleinstieg:** `app/editors/chapter-browser.js` öffnet ohne Kapitelreferenz die Übersicht. Übersicht und globale Einstellungen arbeiten am Dateientwurf der Spieldefinition: Pfeile verändern `chapters`, die Startauswahl verändert `entryChapter`. Mit einer Kapitelreferenz öffnet sich die lokale Navigation. `chapter-settings.js` hält Titel und Anwählbarkeit bis **Speichern** in einem gemeinsamen Entwurf. Ein `ChangeSet` schreibt Kapitel und Sprachdateien gegen dieselbe Basisrevision; in älteren Schemas ohne `chapter.title` liegen die Studio-Titel in `_studio/story-names.json`. `chapter-sections.js` bindet die Autorenformulare, Zuordnungen und Medien an die geöffnete Kapitelreferenz. Verweise aus Inventar und Rätseln tragen diese Referenz in den Facheditor und im Browserverlauf mit.

**Szenenplanung:** `chapter-scenes.js` liest die Startszene über `chapter.entryProfile → profile.scene`. Eine Zuordnung ergänzt nur `chapter.scenes`. Beim Aufklappen verfolgt `app/story/transitions.js` die tatsächlich verknüpften Aktionen ab dieser Szene. Lokale Objektfelder haben wie in der Engine Vorrang vor Vorlagen. Jeder Übergang behält seine Quelldefinition und den Pfad zum konkreten Aufruf. Der Facheditor ändert dort das Ziel über ein revisionsgeprüftes `ChangeSet`. Die Kapiteladresse enthält die aufgeklappte Szene; der Rücksprung liest die Übergänge aus dem gespeicherten Stand neu.

**Fachmodule in `app/editors/`:** `characters.js` verbindet Teamnotizen, Bild und Sprechrolle. `objects.js` unterscheidet platzierbare Vorlagen von Inventararten. `dialogues.js` bearbeitet einzelne Zeilen und Antworten unter ihren stabilen Kennungen. `sequences.js` und `detail-views.js` verwalten Ereignisse, Rätsel und Ansichten; die gemeinsamen Aktionsfelder in `calls.js` lesen Parametervorgaben aus dem installierten Vertrag. `progression.js`, `stage.js` und `animation.js` sind für Startsituationen/Ziele/Spieleinstellungen, räumliche Angaben und Einzelbilder zuständig. `records.js` enthält die gemeinsam verwendeten Listen, Einsatzorte und Formularreihen.

Ein Formular hält seine ursprüngliche `StoryBook`-Revision bis zum Schließen. Die Fachoperation bearbeitet Kopien der **rohen** Projektdefinitionen, also keine durch die Engine bereits expandierten Objektvorlagen. Beim Speichern bündelt `ChangeSet.commit()` die Änderungen für das bestehende `prepare` → Engine-Validierung → `commit`. Neue Dateien haben `base: null`. Eine unregistrierte Datei im Zielpfad oder eine konkurrierende Änderung wird nicht überschrieben. **Abbrechen** führt keine Schreiboperation aus.

**Beispiel Figur übernehmen:** Benötigte grafische Eigenschaften gehen in `entity.template`. Die lokale Objekt-ID und lokale Aktionen bleiben in der Szene; `scene.objects[i].entity` verbindet sie mit der Vorlage. So funktionieren auch bestehende Animationsevents mit Ziel-ID weiter. Ein neuer Auftritt verwendet dieselbe Vorlage. Eine lokale Aktion überschreibt nur `action`; ein neu geschriebenes Gespräch bekommt eine eigene registrierte Dialogdefinition, Textschlüssel und Sprechrolle bzw. einen Verweis auf eine gewählte Rolle.

`tests/story.py` prüft diesen Weg einschließlich Kapitelzuordnung, Konflikt und tatsächlicher Interaktion im exportierten Spiel. Standard ist ein kleines Testprojekt. `tests/editors.py` verbindet die neuen Arbeitsbereiche in einem Autorenweg: eine Sprechbewegung zuweisen, eine Antwort verzweigen, ein Fundstück einem Inventarplatz zuordnen und den geschriebenen Dialog im Export spielen. Die Tests laufen auf temporären Arbeitskopien.

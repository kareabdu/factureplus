package expo.modules.lecturetexte

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Lecture du texte d'une image sur l'appareil (ML Kit, modèle inclus, sans réseau).
 * Renvoie les lignes reconnues avec leur position en pixels, origine en haut à gauche.
 */
class LectureTexteModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LectureTexte")

    AsyncFunction("lireTexteAsync") { uri: String, promise: Promise ->
      val contexte = appContext.reactContext
      if (contexte == null) {
        promise.reject("ERR_CONTEXTE", "Application indisponible", null as Throwable?)
        return@AsyncFunction
      }
      val image = try {
        // fromFilePath applique la rotation EXIF de la photo
        InputImage.fromFilePath(contexte, Uri.parse(uri))
      } catch (e: Exception) {
        promise.reject("ERR_IMAGE", "Image illisible", e)
        return@AsyncFunction
      }
      val lecteur = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      lecteur.process(image)
        .addOnSuccessListener { texte ->
          val lignes = mutableListOf<Map<String, Any>>()
          for (bloc in texte.textBlocks) {
            for (ligne in bloc.lines) {
              val cadre = ligne.boundingBox ?: continue
              lignes.add(
                mapOf(
                  "texte" to ligne.text,
                  "gauche" to cadre.left.toDouble(),
                  "haut" to cadre.top.toDouble(),
                  "droite" to cadre.right.toDouble(),
                  "bas" to cadre.bottom.toDouble()
                )
              )
            }
          }
          lecteur.close()
          promise.resolve(
            mapOf(
              "largeur" to image.width.toDouble(),
              "hauteur" to image.height.toDouble(),
              "lignes" to lignes
            )
          )
        }
        .addOnFailureListener { e ->
          lecteur.close()
          promise.reject("ERR_LECTURE", e.message ?: "Lecture impossible", e)
        }
    }
  }
}

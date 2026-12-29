import ExpoModulesCore
import UIKit
import Vision

/// Lecture du texte d'une image sur l'appareil (Apple Vision, sans réseau).
/// Renvoie les lignes reconnues avec leur position en pixels, origine en haut à gauche.
public class LectureTexteModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LectureTexte")

    AsyncFunction("lireTexteAsync") { (uri: String, promise: Promise) in
      let chemin = uri.hasPrefix("file://") ? (URL(string: uri)?.path ?? uri) : uri
      guard let image = UIImage(contentsOfFile: chemin), let cgImage = image.cgImage else {
        promise.reject("ERR_IMAGE", "Image illisible")
        return
      }
      // Dimensions de l'image telle qu'affichée (rotation EXIF appliquée)
      let largeur = image.size.width * image.scale
      let hauteur = image.size.height * image.scale

      let requete = VNRecognizeTextRequest { requete, erreur in
        if let erreur = erreur {
          promise.reject("ERR_LECTURE", erreur.localizedDescription)
          return
        }
        let observations = (requete.results as? [VNRecognizedTextObservation]) ?? []
        let lignes: [[String: Any]] = observations.compactMap { obs in
          guard let texte = obs.topCandidates(1).first?.string else { return nil }
          // boundingBox : coordonnées normalisées, origine en bas à gauche
          let b = obs.boundingBox
          return [
            "texte": texte,
            "gauche": Double(b.minX * largeur),
            "haut": Double((1 - b.maxY) * hauteur),
            "droite": Double(b.maxX * largeur),
            "bas": Double((1 - b.minY) * hauteur),
          ]
        }
        promise.resolve(["largeur": Double(largeur), "hauteur": Double(hauteur), "lignes": lignes])
      }
      requete.recognitionLevel = .accurate
      requete.usesLanguageCorrection = true
      requete.recognitionLanguages = ["fr-FR", "en-US"]

      let handler = VNImageRequestHandler(cgImage: cgImage, orientation: LectureTexteModule.orientation(image.imageOrientation), options: [:])
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          try handler.perform([requete])
        } catch {
          promise.reject("ERR_LECTURE", error.localizedDescription)
        }
      }
    }
  }

  private static func orientation(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch o {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}

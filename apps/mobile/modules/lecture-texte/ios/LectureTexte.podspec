Pod::Spec.new do |s|
  s.name           = 'LectureTexte'
  s.version        = '1.0.0'
  s.summary        = 'Lecture du texte d’une photo sur l’appareil (Apple Vision), pour FacturePlus'
  s.description    = 'Reconnaissance de texte hors ligne pour les documents fournisseurs.'
  s.license        = 'UNLICENSED'
  s.author         = 'FacturePlus'
  s.homepage       = 'https://factureplus.kareapps.com'
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end

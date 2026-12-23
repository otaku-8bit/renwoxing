// Local macOS companion for the development server. The input stays in memory.
import Foundation
import Vision
import ImageIO
let input = FileHandle.standardInput.readDataToEndOfFile()
guard input.count <= 8 * 1024 * 1024,
      let source = CGImageSourceCreateWithData(input as CFData,nil),
      let properties = CGImageSourceCopyPropertiesAtIndex(source,0,nil) as? [CFString:Any],
      let width = properties[kCGImagePropertyPixelWidth] as? Int,
      let height = properties[kCGImagePropertyPixelHeight] as? Int,
      (1...3072).contains(width), (1...3072).contains(height),
      let image = CGImageSourceCreateImageAtIndex(source,0,nil) else { exit(2) }
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
request.recognitionLanguages = ["zh-Hans", "en-US"]
do {
    try VNImageRequestHandler(cgImage:image,options:[:]).perform([request])
    let text = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator:"\n")
    FileHandle.standardOutput.write(Data(text.prefix(16000).utf8))
} catch { exit(3) }


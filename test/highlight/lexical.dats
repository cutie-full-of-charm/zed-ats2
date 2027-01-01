val x' = 42ULL
//  ^ variable
//   ^ variable
//       ^ number
//           ^ number
val f = .5
//      ^ number
val h = 0x1.fp3
//            ^ number
val a = (* outer (* inner *) tail *) 1
//                            ^ comment
val t = $UNSAFE.cast<int>(1)
//      ^ namespace
//              ^ function
val s = "//// not a comment (* here *)"
//       ^ string
//// disabled
val hidden = 1

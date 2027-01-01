const identifier = /[a-zA-Z_][a-zA-Z_0-9'$]*/;
const exponent = /[eE][+-]?[0-9]+/;
const floatSuffix = /[fFlL]*/;
const dollarKeywords = `
  delay ldelay arrpsz arrptrsize tyrep d2ctype
  effmask effmask_ntm effmask_exn effmask_ref effmask_wrt effmask_all
  extern extkind extype extype_struct extval extfcall extmcall literal
  myfilename mylocation myfunction lst lst_t lst_vt list list_t list_vt
  rec rec_t rec_vt record record_t record_vt tup tup_t tup_vt tuple tuple_t tuple_vt
  break continue raise vararg vcopyenv_v vcopyenv_vt showtype tempenver solver_assert solver_verify
`.trim().split(/\s+/);

// Reject exact builtins as namespace names without rejecting prefixes such as $raiseX.
function namespaceName() {
  const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_";
  const rest = `${letters}0123456789'$`;
  const builtins = new Set(dollarKeywords);
  const prefixes = new Set([""]);
  for (const word of builtins) {
    for (let end = 1; end <= word.length; end++) prefixes.add(word.slice(0, end));
  }
  const starts = [...prefixes].map(prefix => {
    const next = [...(prefix ? rest : letters)].filter(char => !prefixes.has(prefix + char));
    return `${prefix}[${next.join("")}]`;
  });
  const short = [...prefixes].filter(prefix => prefix && !builtins.has(prefix));
  return choice(...short, seq(new RegExp(starts.join("|")), /[a-zA-Z_0-9'$]*/));
}

module.exports = grammar({
  name: "ats2",
  word: $ => $.identifier,
  extras: $ => [/\s/],
  externals: $ => [
    $._block_comment, $._float_dot, $._c_open, $.c_content, $._c_close
  ],

  rules: {
    source_file: $ => repeat($._fragment),

    _fragment: $ => choice(
      $.comment,
      $.let_expression,
      $.local_block,
      $.begin_expression,
      $.string,
      $.char_literal,
      $.c_block,
      $.preproc,
      $.dollar_keyword,
      $.namespace_identifier,
      $.qualified_identifier,
      $.template_application,
      $.external_identifier,
      $.boolean,
      $.function_header,
      $.binding_header,
      $.type_declaration_header,
      $.case_branch_header,
      $.constructor_declaration,
      $.function_call,
      $.keyword,
      $.type,
      $.number,
      $.identifier,
      $.operator,
      $.punctuation
    ),

    let_expression: $ => seq(
      "let", field("declarations", repeat($._fragment)),
      "in", field("body", repeat($._fragment)), "end"
    ),

    local_block: $ => seq("local", repeat($._fragment), "in", repeat($._fragment), "end"),
    begin_expression: $ => seq("begin", repeat($._fragment), "end"),

    _type_expression: $ => choice(
      $.type_application,
      $.type,
      $.identifier
    ),

    type_application: $ => seq(
      field("name", choice(
        $.identifier,
        $.type
      )),
      "(",
      optional(seq(
        field("argument", $._type_expression),
        repeat(seq(
          ",",
          field("argument", $._type_expression)
        ))
      )),
      ")"
    ),

    case_branch_header: $ => prec(3, seq(
      "|",
      field("pattern", choice(
        $.constructor_pattern,
        $.binding_pattern
      )),
      choice("=>", "=>>")
    )),

    constructor_pattern: $ => seq(
      field("name", $.identifier),
      field("arguments", $.pattern_argument_list)
    ),

    binding_pattern: $ => seq(
      field("name", $.identifier)
    ),

    pattern_argument_list: $ => seq(
      "(",
      optional(seq(
        $._pattern_argument,
        repeat(seq(",", $._pattern_argument))
      )),
      ")"
    ),

    _pattern_argument: $ => choice(
      $.identifier,
      $.tuple_pattern
    ),

    tuple_pattern: $ => seq(
      "@",
      "(",
      optional(seq(
        $.identifier,
        repeat(seq(",", $.identifier))
      )),
      ")"
    ),

    c_block: $ => seq($._c_open, optional($.c_content), $._c_close),

    _qualifier: $ => seq(field("namespace", $.namespace_identifier), "."),
    namespace_identifier: _ => token(seq("$", namespaceName())),
    qualified_identifier: $ => seq($._qualifier, field("name", $.identifier)),

    template_identifier: _ => token(seq(identifier, "<")),
    external_identifier: _ => token(seq(identifier, "!")),

    template_application: $ => seq(
      optional($._qualifier),
      field("name", $.template_identifier),
      optional($._template_arguments),
      repeat(seq("><", optional($._template_arguments))),
      ">"
    ),

    _template_arguments: $ => seq($._template_argument, repeat(seq(",", $._template_argument))),
    _template_argument: $ => choice($._type_expression, $.qualified_identifier, $.number),

    function_call: $ => prec(2, seq(
      field("name", choice($.identifier, $.external_identifier, $.qualified_identifier, $.template_application)),
      field("arguments", $.argument_list)
    )),

    argument_list: $ => seq(
      "(",
      optional(seq(
        $._argument,
        repeat(seq(",", $._argument))
      )),
      ")"
    ),

    constructor_declaration: $ => prec(2, seq(
      "|",
      field("name", $.identifier)
    )),

    _argument: $ => seq(
      choice(
        $.identifier,
        $.number,
        $.string,
        $.char_literal,
        $.boolean
      ),
      repeat(seq(
        choice("+", "-", "*", "/"),
        choice(
          $.identifier,
          $.number,
          $.string,
          $.char_literal,
          $.boolean
        )
      ))
    ),

    binding_header: $ => prec(1, seq(
      choice("val", "var"),
      field("name", $.identifier),
      optional(seq(
        ":",
        field("type", $._type_expression)
      ))
    )),


    type_declaration_header: $ => prec(1, seq(
      choice(
        "datatype",
        "datavtype",
        "dataviewtype",
        "dataprop",
        "dataview",

        "typedef",
        "vtypedef",
        "viewtypedef",

        "abstype",
        "absvtype",
        "absviewtype",
        "absprop",
        "absview",

        "datasort",
        "sortdef",
        "propdef",
        "viewdef"
      ),
      field("name", $.identifier)
    )),

    function_header: $ => seq(
      choice(
        "fun", "fn", "fnx",
        "prfun", "implement", "primplement"
      ),

      repeat(field("static_parameters", $.static_parameter_list)),

      field("name", $.identifier),

      repeat(field("static_parameters", $.static_parameter_list)),

      optional(field("parameters", $.parameter_list)),

      optional(seq(
        ":",
        field("return_type", $._type_expression)
      ))
    ),

    static_parameter_list: $ => seq(
      "{",
      $.static_parameter,
      repeat(seq(",", $.static_parameter)),
      optional(seq(
        "|",
        $.static_constraint
      )),
      "}"
    ),

    static_constraint: $ => seq(
      field("left", $.identifier),
      field("operator", $.operator),
      field("right", choice($.identifier, $.number))
    ),


    static_parameter: $ => seq(
      field("name", $.identifier),
      ":",
      field("sort", choice($.type, $.identifier))
    ),

    parameter_list: $ => seq(
      "(",
      optional(seq(
        $.parameter,
        repeat(seq(",", $.parameter))
      )),
      ")"
    ),

    parameter: $ => seq(
      field("name", $.identifier),
      ":",
      field("type", $._type_expression)
    ),

    char_literal: $ => seq(
      "'",
      choice(
        token.immediate(/[^'\\\n]/),
        $.escape_sequence
      ),
      token.immediate("'")
    ),

    preproc: $ => token(prec(3,
      /#[a-zA-Z_][a-zA-Z_0-9]*/
    )),

    dollar_keyword: _ => token(seq("$", choice(...dollarKeywords))),

    boolean: $ => choice("true", "false"),

    comment: $ => choice($._block_comment, $._line_comment, $._eof_comment),
    _line_comment: _ => token(prec(2, /\/\/[^\n]*/)),
    _eof_comment: _ => token(prec(3, /\/\/\/\/[\s\S]*/)),


    string: $ => seq(
      '"',
      repeat(choice(
        token.immediate(/[^"\\\n]+/),
        $.escape_sequence
      )),
      '"'
    ),

    escape_sequence: $ => token.immediate(seq(
      "\\",
      choice(
        /0[xX][0-9a-fA-F]+/,
        /[xX][0-9a-fA-F]+/,
        /[0-7]{1,3}/,
        /[^\n]/
      )
    )),


    keyword: $ => choice(
      "val", "var", "prval", "prvar", "prfn", "praxi", "castfn",
      "extern", "extype", "extval", "exception",
      "typedef", "vtypedef", "viewtypedef", "propdef", "viewdef",
      "datatype", "datavtype", "dataviewtype", "dataprop", "dataview", "datasort",
      "absprop", "absview", "abstype", "abst0ype",
      "abstbox", "absvtbox", "abstflt", "absvtflt", "abstflat", "absvtflat",
      "absvtype", "absvt0ype", "absviewtype", "absviewt0ype",
      "assume", "absimpl", "reassume", "absreimpl",
      "staload", "dynload", "sta", "stacst", "stadef", "stavar",
      "sortdef", "sexpdef", "tkindef",
      "if", "sif", "then", "else", "case", "case+", "case-", "scase", "of",
      "where",
      "and", "rec", "as", "op", "lam", "llam", "fix",
      "macdef", "macrodef", "symintr", "symelim", "overload",
      "infix", "infixl", "infixr", "prefix", "postfix", "nonfix",
      "for", "while", "break", "continue", "try", "with", "when",
      "withtype", "withprop", "withview", "withvtype", "withviewtype",
      "implmnt", "primplmnt", "classdec"
    ),

    type: $ => choice(
      "int", "nat", "bool", "char", "string", "void", "ptr", "size_t",
      "uint", "float", "double", "addr", "ssize_t",
      "list", "list0", "Option",
      "cls", "eff", "prop", "tkind", "tk",
      "t@ype", "type", "t0ype",
      "view", "viewt@ype", "viewtype", "viewt0ype",
      "vtype", "vt0ype"
    ),

    number: $ => choice($._number, seq($._float_dot, $._fraction_digits)),
    _number: _ => token(choice(
      seq(/[1-9][0-9]*|0[xX][0-9a-fA-F]+|0[0-7]*/, /[lLuU]*/),
      seq(/0|[1-9][0-9]*/, choice(seq(/\.[0-9]*/, optional(exponent)), exponent), floatSuffix),
      seq(/0[xX]/, /[0-9a-fA-F]+(?:\.[0-9a-fA-F]*)?|\.[0-9a-fA-F]+/, /[pP][+-]?[0-9]+/, floatSuffix)
    )),
    _fraction_digits: _ => token.immediate(seq(/[0-9]+/, optional(exponent), floatSuffix)),

    identifier: _ => identifier,

    operator: $ => /[+\-*\/=<>!&|%^~?:@#$]+/,

    punctuation: $ => /[(){}\[\],;.]/
  }
});

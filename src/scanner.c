#include "tree_sitter/parser.h"

#include <ctype.h>
#include <limits.h>

// Must match the order of grammar.js's externals.
enum Token { BLOCK_COMMENT, FLOAT_DOT, C_OPEN, C_CONTENT, C_CLOSE };

void *tree_sitter_ats2_external_scanner_create(void) { return NULL; }
void tree_sitter_ats2_external_scanner_destroy(void *payload) { (void)payload; }
unsigned tree_sitter_ats2_external_scanner_serialize(void *payload, char *buffer) {
    (void)payload;
    (void)buffer;
    return 0;
}
void tree_sitter_ats2_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    (void)payload;
    (void)buffer;
    (void)length;
}

static bool take(TSLexer *lexer, int32_t ch) {
    if (lexer->lookahead != ch) return false;
    lexer->advance(lexer, false);
    return true;
}

static bool space(int32_t ch) {
    return ch >= 0 && ch <= UCHAR_MAX && isspace((unsigned char)ch);
}

static bool block_comment(TSLexer *lexer, bool nested) {
    if (!take(lexer, '*')) return false;
    unsigned depth = 1;
    while (depth && !lexer->eof(lexer)) {
        if (nested && take(lexer, '(')) {
            if (take(lexer, '*')) depth++;
        } else if (take(lexer, '*')) {
            if (take(lexer, nested ? ')' : '/')) depth--;
        } else {
            lexer->advance(lexer, false);
        }
    }
    lexer->result_symbol = BLOCK_COMMENT;
    return depth == 0;
}

// Postiats only recognizes external-code delimiters at column zero.
static bool c_region(TSLexer *lexer, const bool *valid) {
    bool content = false;
    while (!lexer->eof(lexer)) {
        lexer->mark_end(lexer);
        if (lexer->get_column(lexer) == 0 && take(lexer, '%')) {
            if (take(lexer, '}')) {
                if (content) {
                    lexer->result_symbol = C_CONTENT;
                    return valid[C_CONTENT];
                }
                lexer->mark_end(lexer);
                lexer->result_symbol = C_CLOSE;
                return valid[C_CLOSE];
            }
        } else {
            lexer->advance(lexer, false);
        }
        content = true;
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = C_CONTENT;
    return content && valid[C_CONTENT];
}

bool tree_sitter_ats2_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid) {
    (void)payload;
    if (valid[C_CLOSE] && !valid[C_OPEN]) return c_region(lexer, valid);
    const bool spaced = space(lexer->lookahead);
    while (space(lexer->lookahead)) lexer->advance(lexer, true);

    if (valid[C_OPEN] && lexer->get_column(lexer) == 0 && take(lexer, '%')) {
        if (!take(lexer, '{')) return false;
        if (take(lexer, '^') || take(lexer, '$')) take(lexer, '2');
        else take(lexer, '#');
        lexer->result_symbol = C_OPEN;
        return true;
    }
    if (valid[FLOAT_DOT] && spaced && take(lexer, '.')) {
        lexer->result_symbol = FLOAT_DOT;
        return lexer->lookahead >= '0' && lexer->lookahead <= '9';
    }
    if (!valid[BLOCK_COMMENT]) return false;
    if (take(lexer, '(')) return block_comment(lexer, true);
    if (take(lexer, '/')) return block_comment(lexer, false);
    return false;
}

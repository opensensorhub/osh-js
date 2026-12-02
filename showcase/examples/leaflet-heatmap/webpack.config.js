/* webpack.config.js */

var HtmlWebpackPlugin = require('html-webpack-plugin');
var path = require('path');


module.exports = {
    entry: path.resolve(__dirname, './heatmap.js'),
    output: {
        filename: 'bundle.heatmap.js',
        path: path.resolve(__dirname, 'dist'),
        clean: true
    },
    resolve: {
        modules: [
            path.resolve(__dirname, 'node_modules'),
        ],
        alias: {
            'osh-js': path.resolve(__dirname, '../../../source')
        }
    },
    module: {
        rules: [
            {
                test: /\.(png|svg|jpg|gif)$/,
                use: [
                    'file-loader',
                ],
            }, {
                test: /\.css$/i,
                use: ['style-loader', 'css-loader'],
            }
        ]
    },
    devServer: {
        static: path.join(__dirname, 'dist'),
        compress: true,
        port: 9000,
        hot: true,
        server: 'https',
        devMiddleware: {
            index: 'heatmap.html'
        },
        historyApiFallback: {
            index: '/heatmap.html'
        }
    },
    devtool: 'source-map',
    plugins: [
        new HtmlWebpackPlugin({
            filename: "heatmap.html",
            template: path.resolve(__dirname, 'heatmap.html')
        }),
    ]
};
